import type { Express, Request, Response } from 'express';
import type { GoogleGenAI } from '@google/genai';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export interface AutoClipTimedSegment {
  start: number;
  end: number;
  text: string;
}

export type AutoClipLayoutMode = 'auto' | 'crop' | 'blur' | 'split';
export type AutoClipExportQuality = 'high' | 'balanced' | 'compact';
export type AutoClipSourceKind = 'upload' | 'direct' | 'cloud' | 'cobalt';

export type AutoClipJobStatus =
  | 'queued'
  | 'downloading'
  | 'probing'
  | 'extracting_audio'
  | 'transcribing'
  | 'analyzing'
  | 'rendering'
  | 'completed'
  | 'failed';

export interface AutoClipResult {
  id: string;
  index: number;
  title: string;
  hookLine: string;
  reason: string;
  startTime: number;
  endTime: number;
  duration: number;
  score: number;
  layoutUsed: 'crop' | 'blur' | 'split';
  focalX: number;
  leftX?: number;
  rightX?: number;
  speakerCount: 1 | 2;
  trackingLabel: string;
  subtitlesBurned: boolean;
  segmentCount: number;
  exportQuality: AutoClipExportQuality;
  fileSizeBytes: number;
  videoUrl: string;
  thumbUrl: string;
  downloadUrl: string;
  srtUrl: string;
  previewText: string;
}

export interface AutoClipJobPublic {
  jobId: string;
  status: AutoClipJobStatus;
  progress: number;
  stageLabel: string;
  message: string;
  sourceName: string;
  sourceType: 'upload' | 'url';
  resolvedSourceKind: AutoClipSourceKind;
  sourceDuration: number;
  sourceWidth: number;
  sourceHeight: number;
  analyzedDuration: number;
  requestedClips: number;
  layoutMode: AutoClipLayoutMode;
  exportQuality: AutoClipExportQuality;
  burnSubtitles: boolean;
  transcriptSnippet: string;
  clips: AutoClipResult[];
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

interface AutoClipJobInternal extends AutoClipJobPublic {
  dir: string;
  sourcePath: string;
  hasAudio: boolean;
  cancelled: boolean;
  clipPaths: Map<string, { mp4: string; srt: string; thumb: string; titleSlug: string }>;
}

export interface AutoClipperDeps {
  ai: GoogleGenAI;
  isSafeExternalUrl: (rawUrl: string) => boolean;
  transcribeAudioWithTimestamps: (
    audioBase64: string,
    audioMimeType: string,
    offsetSeconds: number,
    durationSeconds: number
  ) => Promise<{ text: string; segments: AutoClipTimedSegment[] }>;
  formatError: (err: unknown) => { status: number; message: string };
}

const TEMP_ROOT = path.join(os.tmpdir(), 'clippeak_auto_jobs');
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB hard cap
const MIN_UPLOAD_BYTES = 8 * 1024; // 8 KB sanity check
const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB mobile-safe slices
const MAX_CHUNK_BYTES = 16 * 1024 * 1024; // Safety ceiling per chunk request
const AUDIO_CHUNK_SECONDS = 120; // ~3.8 MB WAV per chunk
const MAX_AUDIO_CHUNKS = 5; // Up to 10 minutes analyzed per run for mobile responsiveness
const JOB_TTL_MS = 45 * 60 * 1000; // 45 min retention
const MAX_CONCURRENT_JOBS = 2;
const ALLOWED_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

interface PendingChunkUpload {
  uploadId: string;
  jobId: string;
  dir: string;
  sourcePath: string;
  sourceName: string;
  totalSize: number;
  receivedBytes: number;
  clipCount: number;
  layoutMode: AutoClipLayoutMode;
  exportQuality: AutoClipExportQuality;
  burnSubtitles: boolean;
  createdAt: number;
  updatedAt: number;
}

const EXPORT_QUALITY_CONFIG: Record<
  AutoClipExportQuality,
  { crf: string; preset: string; audioBitrate: string; label: string }
> = {
  high: { crf: '18', preset: 'fast', audioBitrate: '192k', label: 'High (CRF 18)' },
  balanced: { crf: '20', preset: 'veryfast', audioBitrate: '160k', label: 'Balanced (CRF 20)' },
  compact: { crf: '24', preset: 'veryfast', audioBitrate: '128k', label: 'Compact (CRF 24)' },
};

function parseExportQuality(raw: unknown): AutoClipExportQuality {
  const s = String(raw || 'high').toLowerCase();
  if (s === 'balanced' || s === 'compact' || s === 'high') {
    return s;
  }
  return 'high';
}

function getCobaltBaseUrl(isSafeExternalUrl: (u: string) => boolean): string | null {
  const raw = (process.env.COBALT_API_URL || '').trim().replace(/\/+$/, '');
  if (!raw || !isSafeExternalUrl(raw)) return null;
  return raw;
}

function extractGoogleDriveFileId(parsed: URL): string | null {
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'drive.google.com') return null;
  const pathMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch?.[1]) return pathMatch[1];
  const idParam = parsed.searchParams.get('id');
  if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) return idParam;
  return null;
}

function normalizeAuthorizedCloudUrl(
  rawUrl: string
): { url: string; kind: 'direct' | 'cloud'; label: string } {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    // Authorized public Dropbox share links -> force original raw binary download
    if (host === 'dropbox.com' || host === 'dl.dropboxusercontent.com') {
      parsed.searchParams.set('dl', '1');
      return {
        url: parsed.toString(),
        kind: 'cloud',
        label: 'Dropbox authorized share link',
      };
    }

    // Authorized public Google Drive share links
    const driveId = extractGoogleDriveFileId(parsed);
    if (driveId) {
      return {
        url: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`,
        kind: 'cloud',
        label: 'Google Drive public file link',
      };
    }
  } catch {
    // Let caller handle invalid URL
  }
  return { url: rawUrl, kind: 'direct', label: 'Direct authorized video URL' };
}

async function resolveViaCobalt(
  mediaUrl: string,
  isSafeExternalUrl: (u: string) => boolean
): Promise<{ downloadUrl: string; filename?: string }> {
  const cobaltBase = getCobaltBaseUrl(isSafeExternalUrl);
  if (!cobaltBase) {
    throw new Error('COBALT_API_URL is not configured on this server.');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const cobaltKey = (process.env.COBALT_API_KEY || '').trim();
  if (cobaltKey) {
    headers.Authorization = `Api-Key ${cobaltKey}`;
  }

  const resp = await fetch(`${cobaltBase}/`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      url: mediaUrl,
      videoQuality: '1080',
      downloadMode: 'auto',
      filenameStyle: 'basic',
    }),
    signal: AbortSignal.timeout(25_000),
  });

  const text = await resp.text();
  let parsed: {
    status?: string;
    url?: string;
    filename?: string;
    picker?: Array<{ type?: string; url?: string }>;
    error?: { code?: string } | string;
  } = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Cobalt server returned an invalid response (HTTP ${resp.status}).`);
  }

  if (!resp.ok || parsed.status === 'error') {
    const code = typeof parsed.error === 'string' ? parsed.error : parsed.error?.code;
    throw new Error(code ? `Cobalt error: ${code}` : `Cobalt server returned HTTP ${resp.status}.`);
  }

  const candidateUrl =
    parsed.url || parsed.picker?.find((p) => p.type === 'video' && p.url)?.url || '';
  if (!candidateUrl || !isSafeExternalUrl(candidateUrl)) {
    throw new Error('Cobalt server did not return a safe downloadable video URL.');
  }

  return { downloadUrl: candidateUrl, filename: parsed.filename };
}

const jobs = new Map<string, AutoClipJobInternal>();
const pendingUploads = new Map<string, PendingChunkUpload>();
const sseClients = new Map<string, Set<Response>>();
const jobQueue: string[] = [];
let activeWorkers = 0;

let cachedFfmpegPath: string | null = null;
let cachedFfprobeAvailable: boolean | null = null;

function execFileAsync(
  cmd: string,
  args: string[],
  options: { cwd?: string; timeout?: number; maxBuffer?: number } = {}
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeout ?? 180_000,
        maxBuffer: options.maxBuffer ?? 12 * 1024 * 1024,
        encoding: 'utf8',
      },
      (err, stdout, stderr) => {
        if (err) {
          const enriched = err as Error & { stderr?: string; stdout?: string };
          enriched.stderr = typeof stderr === 'string' ? stderr : '';
          enriched.stdout = typeof stdout === 'string' ? stdout : '';
          reject(enriched);
          return;
        }
        resolve({
          stdout: typeof stdout === 'string' ? stdout : '',
          stderr: typeof stderr === 'string' ? stderr : '',
        });
      }
    );
  });
}

function execFileBufferAsync(
  cmd: string,
  args: string[],
  timeout = 20_000
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        timeout,
        maxBuffer: 10 * 1024 * 1024,
        encoding: 'buffer',
      },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout));
      }
    );
  });
}

async function resolveFfmpeg(): Promise<string | null> {
  if (cachedFfmpegPath) return cachedFfmpegPath;
  for (const candidate of ['ffmpeg', '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    try {
      await execFileAsync(candidate, ['-version'], { timeout: 5000 });
      cachedFfmpegPath = candidate;
      return candidate;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function hasFfprobe(): Promise<boolean> {
  if (cachedFfprobeAvailable !== null) return cachedFfprobeAvailable;
  try {
    await execFileAsync('ffprobe', ['-version'], { timeout: 5000 });
    cachedFfprobeAvailable = true;
  } catch {
    cachedFfprobeAvailable = false;
  }
  return cachedFfprobeAvailable;
}

function isRestrictedSocialWatchUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const isYouTube =
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com';
    if (isYouTube) {
      return 'YouTube links cannot be scraped automatically because YouTube only allows officially authorized downloads or owner-exported files. Please upload your video file or paste an authorized direct MP4/MOV/WebM/MKV URL.';
    }
    const isOtherSocial =
      host === 'instagram.com' ||
      host === 'tiktok.com' ||
      host === 'vm.tiktok.com' ||
      host === 'facebook.com' ||
      host === 'fb.watch' ||
      host === 'twitter.com' ||
      host === 'x.com' ||
      host === 'vimeo.com';
    if (isOtherSocial) {
      return 'Social platform watch pages are not scraped automatically. Please upload your video file or paste an authorized direct MP4/MOV/WebM/MKV URL.';
    }
    if (/\.m3u8(\?|$)/i.test(parsed.pathname + parsed.search)) {
      return 'HLS live streams (.m3u8) are supported in the Live 9:16 tab. For Auto Clipper, upload a video file or provide a direct MP4/MOV/WebM/MKV URL.';
    }
    return null;
  } catch {
    return 'Please enter a valid http:// or https:// video URL.';
  }
}

function sanitizeFileName(name: string): string {
  const base = path.basename(name || 'video.mp4').replace(/[^\w.\- ]+/g, '_').trim();
  return base.slice(0, 80) || 'video.mp4';
}

function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'clip'
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toPublicJob(job: AutoClipJobInternal): AutoClipJobPublic {
  return {
    jobId: job.jobId,
    status: job.status,
    progress: job.progress,
    stageLabel: job.stageLabel,
    message: job.message,
    sourceName: job.sourceName,
    sourceType: job.sourceType,
    resolvedSourceKind: job.resolvedSourceKind,
    sourceDuration: job.sourceDuration,
    sourceWidth: job.sourceWidth,
    sourceHeight: job.sourceHeight,
    analyzedDuration: job.analyzedDuration,
    requestedClips: job.requestedClips,
    layoutMode: job.layoutMode,
    exportQuality: job.exportQuality,
    burnSubtitles: job.burnSubtitles,
    transcriptSnippet: job.transcriptSnippet,
    clips: job.clips,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function emitJobUpdate(job: AutoClipJobInternal): void {
  job.updatedAt = Date.now();
  const payload = JSON.stringify(toPublicJob(job));
  const listeners = sseClients.get(job.jobId);
  if (!listeners || listeners.size === 0) return;

  for (const res of listeners) {
    try {
      res.write(`data: ${payload}\n\n`);
      if (job.status === 'completed' || job.status === 'failed') {
        res.end();
        listeners.delete(res);
      }
    } catch {
      listeners.delete(res);
    }
  }
  if (listeners.size === 0) {
    sseClients.delete(job.jobId);
  }
}

function setJobProgress(
  job: AutoClipJobInternal,
  status: AutoClipJobStatus,
  progress: number,
  stageLabel: string,
  message: string
): void {
  job.status = status;
  job.progress = clamp(Math.round(progress), 0, 100);
  job.stageLabel = stageLabel;
  job.message = message;
  emitJobUpdate(job);
}

function failJob(job: AutoClipJobInternal, message: string): void {
  job.status = 'failed';
  job.stageLabel = 'Processing failed';
  job.message = message;
  job.error = message;
  emitJobUpdate(job);
}

function parseExtension(fileNameOrUrl: string): string {
  try {
    const clean = fileNameOrUrl.split('?')[0].split('#')[0];
    const ext = path.extname(clean).toLowerCase();
    return ALLOWED_EXTENSIONS.has(ext) ? ext : '';
  } catch {
    return '';
  }
}

function parseLayoutMode(raw: unknown): AutoClipLayoutMode {
  const s = String(raw || 'auto').toLowerCase();
  if (s === 'crop' || s === 'blur' || s === 'split' || s === 'auto') {
    return s;
  }
  return 'auto';
}

function parseClipCount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 6;
  return clamp(Math.round(num), 5, 10);
}

function parseBooleanFlag(raw: unknown, defaultVal = true): boolean {
  if (raw === undefined || raw === null || raw === '') return defaultVal;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw).toLowerCase();
  return s !== 'false' && s !== '0' && s !== 'no';
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatAssTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

function wrapCaptionLines(text: string, maxChars = 24): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 4 && text.length <= maxChars) return words.join(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2).join('\n');
}

function buildSrtContent(segments: AutoClipTimedSegment[]): string {
  return segments
    .map((seg, idx) => {
      const text = wrapCaptionLines(seg.text, 32);
      return `${idx + 1}\n${formatSrtTimestamp(seg.start)} --> ${formatSrtTimestamp(seg.end)}\n${text}\n`;
    })
    .join('\n');
}

function buildAssContent(segments: AutoClipTimedSegment[]): string {
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    // Bold crisp white text, dark outline, subtle shadow, positioned in 9:16 mobile safe zone (MarginV=300)
    'Style: ClipPeak,DejaVu Sans,68,&H00FFFFFF,&H0033D7FF,&H0008080A,&H80000000,-1,0,0,0,100,100,0,0,1,6,3,2,72,72,300,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = segments.map((seg) => {
    const wrapped = wrapCaptionLines(seg.text, 24);
    const escaped = escapeAssText(wrapped);
    return `Dialogue: 0,${formatAssTimestamp(seg.start)},${formatAssTimestamp(seg.end)},ClipPeak,,0,0,0,,${escaped}`;
  });

  return `${header.join('\n')}\n${events.join('\n')}\n`;
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function probeMedia(
  ffmpegBin: string,
  filePath: string
): Promise<{ duration: number; width: number; height: number; hasAudio: boolean }> {
  if (await hasFfprobe()) {
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration:stream=codec_type,width,height',
          '-of',
          'json',
          filePath,
        ],
        { timeout: 20_000 }
      );
      const data = JSON.parse(stdout) as {
        format?: { duration?: string };
        streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
      };
      const videoStream = data.streams?.find((s) => s.codec_type === 'video');
      const audioStream = data.streams?.find((s) => s.codec_type === 'audio');
      const duration = Number(data.format?.duration || 0);
      if (duration > 0 && videoStream?.width && videoStream?.height) {
        return {
          duration,
          width: videoStream.width,
          height: videoStream.height,
          hasAudio: Boolean(audioStream),
        };
      }
    } catch {
      // Fall back to parsing ffmpeg -i stderr
    }
  }

  let stderr = '';
  try {
    const out = await execFileAsync(ffmpegBin, ['-hide_banner', '-i', filePath], { timeout: 15_000 });
    stderr = out.stderr;
  } catch (err) {
    stderr = (err as { stderr?: string }).stderr || '';
  }

  const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const dimMatch = stderr.match(/Stream #[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})(?:[\s,]|$)/);
  const hasAudio = /Stream #[^\n]*Audio:/i.test(stderr);
  const duration = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0;
  const width = dimMatch ? Number(dimMatch[1]) : 0;
  const height = dimMatch ? Number(dimMatch[2]) : 0;

  if (duration <= 0 || width <= 0 || height <= 0) {
    throw new Error('Could not read video stream metadata. Please provide a valid MP4, MOV, WebM, or MKV video.');
  }
  return { duration, width, height, hasAudio };
}

interface SubjectTrackingResult {
  focalX: number;
  leftX?: number;
  rightX?: number;
  speakerCount: 1 | 2;
  trackingLabel: string;
}

/**
 * Samples real video frames using FFmpeg rawvideo output and computes a skin-tone
 * + horizontal edge-energy centroid to reframe 16:9 clips onto active subjects.
 */
async function analyzeClipSubject(
  ffmpegBin: string,
  sourcePath: string,
  startTime: number,
  endTime: number,
  sourceWidth: number,
  sourceHeight: number
): Promise<SubjectTrackingResult> {
  const aspect = sourceWidth / Math.max(1, sourceHeight);
  // Already portrait or square — center framing preserves full subject
  if (aspect <= 1.05) {
    return {
      focalX: 0.5,
      speakerCount: 1,
      trackingLabel: 'Portrait source framed',
    };
  }

  const sampleWidth = 160;
  const sampleHeight = Math.max(60, Math.round((sampleWidth / aspect) / 2) * 2);
  const duration = Math.max(1, endTime - startTime);
  const sampleCount = 5;
  const colWeights = new Float64Array(sampleWidth);
  let validFrames = 0;

  for (let i = 0; i < sampleCount; i++) {
    const t = startTime + (duration * (i + 0.5)) / sampleCount;
    try {
      const buf = await execFileBufferAsync(
        ffmpegBin,
        [
          '-ss',
          t.toFixed(2),
          '-i',
          sourcePath,
          '-frames:v',
          '1',
          '-vf',
          `scale=${sampleWidth}:${sampleHeight}`,
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgb24',
          'pipe:1',
        ],
        12_000
      );
      if (buf.length < sampleWidth * sampleHeight * 3) continue;
      validFrames++;

      // Ignore far top/bottom margins where overlays or desks sit
      const yMin = Math.floor(sampleHeight * 0.12);
      const yMax = Math.ceil(sampleHeight * 0.82);

      for (let y = yMin; y < yMax; y++) {
        for (let x = 2; x < sampleWidth - 2; x++) {
          const idx = (y * sampleWidth + x) * 3;
          const r = buf[idx];
          const g = buf[idx + 1];
          const b = buf[idx + 2];

          // YCbCr skin-tone detector (broad range across skin tones)
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          const isSkin =
            luma > 45 &&
            luma < 245 &&
            cb >= 77 &&
            cb <= 127 &&
            cr >= 133 &&
            cr <= 178;

          // Horizontal detail/contrast energy (subject silhouette & motion cue)
          const idxPrev = (y * sampleWidth + (x - 1)) * 3;
          const idxNext = (y * sampleWidth + (x + 1)) * 3;
          const grad =
            Math.abs(r - buf[idxPrev]) +
            Math.abs(g - buf[idxNext + 1]) +
            Math.abs(b - buf[idxPrev + 2]);

          const weight = (isSkin ? 4.2 : 0) + (grad > 38 ? 0.55 : 0);
          if (weight > 0) {
            colWeights[x] += weight;
          }
        }
      }
    } catch {
      // Skip unreadable sample frame
    }
  }

  if (validFrames === 0) {
    return {
      focalX: 0.5,
      speakerCount: 1,
      trackingLabel: 'Center subject framed',
    };
  }

  // Smooth column weights slightly
  const smooth = new Float64Array(sampleWidth);
  for (let x = 0; x < sampleWidth; x++) {
    let sum = 0;
    let cnt = 0;
    for (let k = -4; k <= 4; k++) {
      const xi = x + k;
      if (xi >= 0 && xi < sampleWidth) {
        sum += colWeights[xi];
        cnt++;
      }
    }
    smooth[x] = sum / Math.max(1, cnt);
  }

  const totalMass = smooth.reduce((acc, v) => acc + v, 0);
  if (totalMass <= 1) {
    return {
      focalX: 0.5,
      speakerCount: 1,
      trackingLabel: 'Center subject framed',
    };
  }

  let weightedX = 0;
  for (let x = 0; x < sampleWidth; x++) {
    weightedX += x * smooth[x];
  }
  const focalX = clamp(weightedX / totalMass / sampleWidth, 0.16, 0.84);

  // Dual-speaker detection: compare left vs right halves with separation gap
  const leftEnd = Math.floor(sampleWidth * 0.44);
  const rightStart = Math.floor(sampleWidth * 0.56);
  let leftMass = 0;
  let leftWeighted = 0;
  let rightMass = 0;
  let rightWeighted = 0;
  for (let x = 0; x < leftEnd; x++) {
    leftMass += smooth[x];
    leftWeighted += x * smooth[x];
  }
  for (let x = rightStart; x < sampleWidth; x++) {
    rightMass += smooth[x];
    rightWeighted += x * smooth[x];
  }
  let midMass = 0;
  for (let x = leftEnd; x < rightStart; x++) {
    midMass += smooth[x];
  }
  const midAvg = midMass / Math.max(1, rightStart - leftEnd);
  const leftAvg = leftMass / Math.max(1, leftEnd);
  const rightAvg = rightMass / Math.max(1, sampleWidth - rightStart);

  const balance = Math.min(leftMass, rightMass) / Math.max(1, Math.max(leftMass, rightMass));
  const valleyCheck = midAvg < Math.max(leftAvg, rightAvg) * 0.82;
  const dualDetected = aspect >= 1.35 && balance >= 0.48 && valleyCheck;

  if (dualDetected) {
    const leftX = clamp(leftWeighted / Math.max(1, leftMass) / sampleWidth, 0.15, 0.42);
    const rightX = clamp(rightWeighted / Math.max(1, rightMass) / sampleWidth, 0.58, 0.85);
    return {
      focalX,
      leftX,
      rightX,
      speakerCount: 2,
      trackingLabel: 'Dual-speaker auto-split',
    };
  }

  const pct = Math.round(focalX * 100);
  const sideLabel =
    focalX < 0.43 ? `Left subject tracked (${pct}%)` : focalX > 0.57 ? `Right subject tracked (${pct}%)` : `Center subject tracked (${pct}%)`;

  return {
    focalX,
    speakerCount: 1,
    trackingLabel: sideLabel,
  };
}

interface CandidateMoment {
  title: string;
  hookLine: string;
  reason: string;
  startTime: number;
  endTime: number;
  score: number;
}

function parseJsonResponse<T>(raw: string): T | null {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function identifyViralMoments(
  ai: GoogleGenAI,
  segments: AutoClipTimedSegment[],
  analyzedDuration: number,
  requestedClips: number
): Promise<CandidateMoment[]> {
  const transcriptLines = segments
    .map((s) => `[${formatClock(s.start)} - ${formatClock(s.end)}] ${s.text}`)
    .join('\n')
    .slice(0, 28_000);

  const idealMinDur = analyzedDuration < 60 ? 8 : 14;
  const idealMaxDur = analyzedDuration < 90 ? Math.min(35, analyzedDuration) : 58;
  const effectiveTarget =
    analyzedDuration < 55
      ? Math.max(1, Math.min(requestedClips, Math.floor(analyzedDuration / 10)))
      : Math.min(requestedClips, Math.max(2, Math.floor(analyzedDuration / 14)));

  const prompt = [
    `Analyze this timestamped video transcript (total analyzed duration: ${Math.round(analyzedDuration)} seconds).`,
    `Identify the ${effectiveTarget} most engaging, high-retention vertical short-form clips.`,
    `Rules:`,
    `- Return EXACTLY ${effectiveTarget} clips if the transcript allows, sorted from highest engagement score to lowest.`,
    `- Each clip must be between ${idealMinDur} and ${Math.round(idealMaxDur)} seconds long, within [0, ${analyzedDuration.toFixed(1)}].`,
    `- Start on a strong hook sentence and end on a clean concluding thought (do not cut mid-sentence).`,
    `- Avoid overlapping timestamps between clips whenever possible.`,
    `- Write punchy, accurate titles and hooks based ONLY on what is actually spoken in the transcript (keep the original language).`,
    `- Return strict JSON matching this schema: { "clips": [ { "title": string, "hookLine": string, "reason": string, "startTime": number, "endTime": number, "score": number } ] }`,
    '',
    'TRANSCRIPT:',
    transcriptLines,
  ].join('\n');

  const models: Array<{ model: string; thinking_level: 'minimal' }> = [
    { model: 'gemini-helium', thinking_level: 'minimal' },
    { model: 'gemini-3.5-flash-lite', thinking_level: 'minimal' },
  ];

  let parsed: { clips?: CandidateMoment[] } | null = null;
  let lastErr: unknown = null;

  for (const cfg of models) {
    try {
      const resp = await Promise.race([
        ai.interactions.create({
          model: cfg.model,
          system_instruction:
            'You are an expert short-form video editor who selects high-retention viral moments from real timestamped transcripts. Always respond with valid JSON only.',
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                clips: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      hookLine: { type: 'string' },
                      reason: { type: 'string' },
                      startTime: { type: 'number' },
                      endTime: { type: 'number' },
                      score: { type: 'number' },
                    },
                    required: ['title', 'hookLine', 'reason', 'startTime', 'endTime', 'score'],
                  },
                },
              },
              required: ['clips'],
            },
          },
          generation_config: { thinking_level: cfg.thinking_level },
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`${cfg.model} timed out after 12s`)), 12_000)
        ),
      ]);
      parsed = parseJsonResponse<{ clips?: CandidateMoment[] }>(resp.output_text || '');
      if (parsed?.clips && parsed.clips.length > 0) break;
    } catch (err) {
      lastErr = err;
    }
  }

  const normalized: CandidateMoment[] = [];
  if (parsed?.clips?.length) {
    for (const c of parsed.clips) {
      const start = clamp(Number(c.startTime) || 0, 0, Math.max(0, analyzedDuration - 4));
      let end = clamp(Number(c.endTime) || start + 20, start + 6, analyzedDuration);
      if (end - start > 60) end = start + 60;
      if (end - start < 6) continue;
      // Avoid near-duplicate overlaps (>65%)
      const overlaps = normalized.some((existing) => {
        const overlap = Math.min(existing.endTime, end) - Math.max(existing.startTime, start);
        const minLen = Math.min(existing.endTime - existing.startTime, end - start);
        return overlap > minLen * 0.65;
      });
      if (overlaps) continue;
      normalized.push({
        title: String(c.title || 'Highlight Clip').trim().slice(0, 72),
        hookLine: String(c.hookLine || '').trim().slice(0, 120),
        reason: String(c.reason || 'Strong pacing and engaging moment.').trim().slice(0, 180),
        startTime: Number(start.toFixed(2)),
        endTime: Number(end.toFixed(2)),
        score: clamp(Math.round(Number(c.score) || 82), 50, 99),
      });
      if (normalized.length >= requestedClips) break;
    }
  }

  if (normalized.length === 0) {
    if (lastErr) {
      console.warn('[AutoClipper] Falling back to transcript density windowing after AI error:', lastErr);
    }
    // Honest transcript-based evenly spaced windows anchored to real spoken lines
    const windowCount = Math.max(1, effectiveTarget);
    const windowLen = clamp(analyzedDuration / windowCount, 8, 45);
    for (let i = 0; i < windowCount; i++) {
      const start = Number((i * windowLen).toFixed(2));
      const end = Number(Math.min(analyzedDuration, start + windowLen).toFixed(2));
      if (end - start < 6) continue;
      const windowSegs = segments.filter((s) => s.end > start && s.start < end);
      const hook = windowSegs[0]?.text || `Segment ${i + 1}`;
      normalized.push({
        title: hook.slice(0, 52),
        hookLine: hook.slice(0, 100),
        reason: 'Selected from spoken transcript window.',
        startTime: start,
        endTime: end,
        score: Math.max(70, 90 - i * 3),
      });
    }
  }

  return normalized;
}

/**
 * Generates real highlight windows when a video has no spoken dialogue (music, B-roll,
 * screen recordings, silent reels) or if transcription is temporarily unavailable.
 */
async function buildNonSpeechMoments(
  ffmpegBin: string,
  sourcePath: string,
  duration: number,
  requestedClips: number,
  hasAudio: boolean
): Promise<CandidateMoment[]> {
  const effectiveTarget =
    duration < 45
      ? Math.max(1, Math.min(requestedClips, Math.floor(duration / 10)))
      : Math.min(requestedClips, Math.max(2, Math.floor(duration / 12)));

  const windowLen = clamp(duration / effectiveTarget, 8, 45);
  const scoredWindows: Array<{ start: number; end: number; energy: number }> = [];

  for (let i = 0; i < effectiveTarget; i++) {
    const start = Number((i * windowLen).toFixed(2));
    const end = Number(Math.min(duration, start + windowLen).toFixed(2));
    if (end - start < 5) continue;

    let energy = 0;
    if (hasAudio) {
      try {
        const res = await execFileAsync(
          ffmpegBin,
          [
            '-hide_banner',
            '-ss',
            start.toFixed(2),
            '-t',
            Math.min(12, end - start).toFixed(2),
            '-i',
            sourcePath,
            '-af',
            'volumedetect',
            '-f',
            'null',
            '-',
          ],
          { timeout: 12_000 }
        );
        const match = res.stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
        energy = match ? Number(match[1]) : -30;
      } catch (err) {
        const stderr = (err as { stderr?: string }).stderr || '';
        const match = stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
        energy = match ? Number(match[1]) : -30;
      }
    }
    scoredWindows.push({ start, end, energy });
  }

  // Sort by highest real audio energy (keeps original order when silent)
  if (hasAudio) {
    scoredWindows.sort((a, b) => b.energy - a.energy);
  }

  return scoredWindows.slice(0, requestedClips).map((w, idx) => ({
    title: `Highlight Clip ${idx + 1}`,
    hookLine: '',
    reason: hasAudio
      ? 'Selected from audio energy peaks (no clear speech transcript detected).'
      : 'Selected from visual timeline window (no audio track present).',
    startTime: w.start,
    endTime: w.end,
    score: Math.max(70, 92 - idx * 3),
  }));
}

function buildCropExprForAspect(
  sourceWidth: number,
  sourceHeight: number,
  targetW: number,
  targetH: number,
  focalX: number
): string {
  const srcRatio = sourceWidth / Math.max(1, sourceHeight);
  const dstRatio = targetW / targetH;
  if (srcRatio > dstRatio) {
    // Source is wider than destination — scale height to targetH, crop horizontally using focalX
    const scaledW = Math.max(targetW, Math.round((sourceWidth * targetH) / sourceHeight / 2) * 2);
    const maxOffset = Math.max(0, scaledW - targetW);
    const x = Math.round(clamp(focalX * scaledW - targetW / 2, 0, maxOffset) / 2) * 2;
    return `scale=${scaledW}:${targetH},crop=${targetW}:${targetH}:${x}:0`;
  }
  // Source is taller or equal — scale width to targetW, crop vertically near upper-middle
  const scaledH = Math.max(targetH, Math.round((sourceHeight * targetW) / sourceWidth / 2) * 2);
  const maxOffset = Math.max(0, scaledH - targetH);
  const y = Math.round(clamp(maxOffset * 0.35, 0, maxOffset) / 2) * 2;
  return `scale=${targetW}:${scaledH},crop=${targetW}:${targetH}:0:${y}`;
}

async function renderClipMp4(params: {
  ffmpegBin: string;
  jobDir: string;
  sourcePath: string;
  startTime: number;
  endTime: number;
  sourceWidth: number;
  sourceHeight: number;
  hasAudio: boolean;
  layout: 'crop' | 'blur' | 'split';
  exportQuality: AutoClipExportQuality;
  focalX: number;
  leftX: number;
  rightX: number;
  assFileName: string | null;
  outputFileName: string;
}): Promise<void> {
  const duration = Math.max(1, params.endTime - params.startTime);
  const assSuffix = params.assFileName ? `,ass=${params.assFileName}` : '';
  const quality = EXPORT_QUALITY_CONFIG[params.exportQuality] || EXPORT_QUALITY_CONFIG.high;

  const args: string[] = [
    '-y',
    '-ss',
    params.startTime.toFixed(2),
    '-i',
    params.sourcePath,
    '-t',
    duration.toFixed(2),
  ];

  if (params.layout === 'blur') {
    const bg = buildCropExprForAspect(params.sourceWidth, params.sourceHeight, 1080, 1920, 0.5);
    const filterComplex = `[0:v]${bg},boxblur=20:2[bg];[0:v]scale=1080:-2:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1${assSuffix}[vout]`;
    args.push('-filter_complex', filterComplex, '-map', '[vout]');
  } else if (params.layout === 'split') {
    const topCrop = buildCropExprForAspect(params.sourceWidth, params.sourceHeight, 1080, 960, params.leftX);
    const botCrop = buildCropExprForAspect(params.sourceWidth, params.sourceHeight, 1080, 960, params.rightX);
    const filterComplex = `[0:v]split=2[vtop][vbot];[vtop]${topCrop}[top];[vbot]${botCrop}[bot];[top][bot]vstack=inputs=2,setsar=1${assSuffix}[vout]`;
    args.push('-filter_complex', filterComplex, '-map', '[vout]');
  } else {
    const cropChain = buildCropExprForAspect(
      params.sourceWidth,
      params.sourceHeight,
      1080,
      1920,
      params.focalX
    );
    args.push('-vf', `${cropChain},setsar=1${assSuffix}`);
  }

  if (params.hasAudio) {
    args.push('-map', '0:a:0?', '-c:a', 'aac', '-b:a', quality.audioBitrate, '-ac', '2', '-ar', '44100');
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v',
    'libx264',
    '-preset',
    quality.preset,
    '-crf',
    quality.crf,
    '-pix_fmt',
    'yuv420p',
    '-r',
    '30',
    '-movflags',
    '+faststart',
    params.outputFileName
  );

  await execFileAsync(params.ffmpegBin, args, {
    cwd: params.jobDir,
    timeout: 180_000,
    maxBuffer: 16 * 1024 * 1024,
  });
}

async function processJob(jobId: string, deps: AutoClipperDeps): Promise<void> {
  const job = jobs.get(jobId);
  if (!job || job.cancelled) return;

  try {
    const ffmpegBin = await resolveFfmpeg();
    if (!ffmpegBin) {
      failJob(job, 'FFmpeg is not installed on the server. Install FFmpeg to enable 9:16 processing.');
      return;
    }

    setJobProgress(job, 'probing', 8, 'Inspecting video', 'Reading resolution, duration, and audio stream…');
    const meta = await probeMedia(ffmpegBin, job.sourcePath);
    if (job.cancelled) return;

    job.sourceDuration = Number(meta.duration.toFixed(2));
    job.sourceWidth = meta.width;
    job.sourceHeight = meta.height;
    job.hasAudio = meta.hasAudio;

    if (meta.duration < 5) {
      failJob(job, 'Video is too short to clip (minimum 5 seconds required).');
      return;
    }

    const analyzedDuration = Math.min(meta.duration, AUDIO_CHUNK_SECONDS * MAX_AUDIO_CHUNKS);
    job.analyzedDuration = Number(analyzedDuration.toFixed(2));
    const chunkCount = meta.hasAudio
      ? Math.max(1, Math.ceil(analyzedDuration / AUDIO_CHUNK_SECONDS))
      : 0;

    // Extract & transcribe audio chunks (resilient: never fails entire job on non-speech/music)
    const allSegments: AutoClipTimedSegment[] = [];
    const transcriptParts: string[] = [];

    for (let i = 0; i < chunkCount; i++) {
      if (job.cancelled) return;
      const offset = i * AUDIO_CHUNK_SECONDS;
      const chunkDur = Math.min(AUDIO_CHUNK_SECONDS, analyzedDuration - offset);
      if (chunkDur < 1) break;

      const audioPath = path.join(job.dir, `audio_${i}.wav`);
      try {
        setJobProgress(
          job,
          'extracting_audio',
          12 + (i / chunkCount) * 14,
          'Extracting audio',
          `Preparing audio segment ${i + 1} of ${chunkCount}…`
        );

        await execFileAsync(
          ffmpegBin,
          [
            '-y',
            '-ss',
            offset.toFixed(2),
            '-i',
            job.sourcePath,
            '-t',
            chunkDur.toFixed(2),
            '-vn',
            '-ac',
            '1',
            '-ar',
            '16000',
            '-acodec',
            'pcm_s16le',
            audioPath,
          ],
          { timeout: 60_000 }
        );

        if (job.cancelled) return;
        setJobProgress(
          job,
          'transcribing',
          26 + (i / chunkCount) * 24,
          'Transcribing speech',
          `Transcribing spoken words with timestamps (${i + 1}/${chunkCount})…`
        );

        const audioBytes = await fs.readFile(audioPath);
        const audioBase64 = audioBytes.toString('base64');
        await fs.unlink(audioPath).catch(() => {});

        const transcribed = await deps.transcribeAudioWithTimestamps(
          audioBase64,
          'audio/wav',
          offset,
          chunkDur
        );
        if (transcribed.text) transcriptParts.push(transcribed.text);
        if (transcribed.segments.length > 0) allSegments.push(...transcribed.segments);
      } catch (chunkErr) {
        await fs.unlink(audioPath).catch(() => {});
        console.warn(`[AutoClipper] Chunk ${i + 1}/${chunkCount} transcription skipped:`, chunkErr);
      }
    }

    if (job.cancelled) return;

    let moments: CandidateMoment[] = [];
    if (allSegments.length > 0) {
      job.transcriptSnippet = transcriptParts.join(' ').trim().slice(0, 420);

      setJobProgress(
        job,
        'analyzing',
        54,
        'Finding viral moments',
        `Analyzing ${allSegments.length} timestamped subtitle phrases for ${job.requestedClips} clips…`
      );

      moments = await identifyViralMoments(
        deps.ai,
        allSegments,
        analyzedDuration,
        job.requestedClips
      );
    } else {
      setJobProgress(
        job,
        'analyzing',
        54,
        'Scanning highlight peaks',
        meta.hasAudio
          ? 'No clear speech transcript found — scanning audio energy peaks for 9:16 clips…'
          : 'No audio track detected — splitting video into balanced 9:16 highlight clips…'
      );
      moments = await buildNonSpeechMoments(
        ffmpegBin,
        job.sourcePath,
        analyzedDuration,
        job.requestedClips,
        meta.hasAudio
      );
    }
    if (job.cancelled) return;

    if (moments.length === 0) {
      failJob(job, 'Could not find clip segments inside this video.');
      return;
    }

    const totalClips = moments.length;
    for (let i = 0; i < totalClips; i++) {
      if (job.cancelled) return;
      const m = moments[i];
      const clipId = `clip-${i + 1}-${crypto.randomBytes(3).toString('hex')}`;
      const basePct = 60 + (i / totalClips) * 38;

      setJobProgress(
        job,
        'rendering',
        basePct,
        `Reframing & rendering ${i + 1}/${totalClips}`,
        `Tracking subject & exporting 1080×1920 MP4: "${m.title}"…`
      );

      const tracking = await analyzeClipSubject(
        ffmpegBin,
        job.sourcePath,
        m.startTime,
        m.endTime,
        job.sourceWidth,
        job.sourceHeight
      );

      let chosenLayout: 'crop' | 'blur' | 'split';
      if (job.layoutMode === 'auto') {
        chosenLayout =
          tracking.speakerCount === 2 && job.sourceWidth / Math.max(1, job.sourceHeight) >= 1.35
            ? 'split'
            : 'crop';
      } else {
        chosenLayout = job.layoutMode;
      }

      const clipDuration = Math.max(1, m.endTime - m.startTime);
      const clipSegments: AutoClipTimedSegment[] = allSegments
        .filter((s) => s.end > m.startTime && s.start < m.endTime)
        .map((s) => ({
          start: clamp(s.start - m.startTime, 0, Math.max(0, clipDuration - 0.1)),
          end: clamp(s.end - m.startTime, 0.15, clipDuration),
          text: s.text,
        }))
        .filter((s) => s.end > s.start && s.text.trim().length > 0);

      const srtName = `${clipId}.srt`;
      const assName = `${clipId}.ass`;
      const mp4Name = `${clipId}.mp4`;
      const srtPath = path.join(job.dir, srtName);
      const assPath = path.join(job.dir, assName);
      const mp4Path = path.join(job.dir, mp4Name);

      await fs.writeFile(srtPath, buildSrtContent(clipSegments), 'utf8');
      let actuallyBurned = job.burnSubtitles && clipSegments.length > 0;
      if (actuallyBurned) {
        await fs.writeFile(assPath, buildAssContent(clipSegments), 'utf8');
      }

      try {
        try {
          await renderClipMp4({
            ffmpegBin,
            jobDir: job.dir,
            sourcePath: job.sourcePath,
            startTime: m.startTime,
            endTime: m.endTime,
            sourceWidth: job.sourceWidth,
            sourceHeight: job.sourceHeight,
            hasAudio: job.hasAudio,
            layout: chosenLayout,
            exportQuality: job.exportQuality,
            focalX: tracking.focalX,
            leftX: tracking.leftX ?? 0.28,
            rightX: tracking.rightX ?? 0.72,
            assFileName: actuallyBurned ? assName : null,
            outputFileName: mp4Name,
          });
        } catch (renderErr) {
          if (!actuallyBurned) throw renderErr;
          // Retry cleanly without burned ASS subtitles if font/script caused a libass error
          console.warn(`[AutoClipper] Retrying clip ${clipId} without ASS burn:`, renderErr);
          actuallyBurned = false;
          await renderClipMp4({
            ffmpegBin,
            jobDir: job.dir,
            sourcePath: job.sourcePath,
            startTime: m.startTime,
            endTime: m.endTime,
            sourceWidth: job.sourceWidth,
            sourceHeight: job.sourceHeight,
            hasAudio: job.hasAudio,
            layout: chosenLayout,
            exportQuality: job.exportQuality,
            focalX: tracking.focalX,
            leftX: tracking.leftX ?? 0.28,
            rightX: tracking.rightX ?? 0.72,
            assFileName: null,
            outputFileName: mp4Name,
          });
        }

        const thumbName = `${clipId}.jpg`;
        const thumbPath = path.join(job.dir, thumbName);
        try {
          await execFileAsync(
            ffmpegBin,
            [
              '-y',
              '-ss',
              Math.min(1, clipDuration * 0.2).toFixed(2),
              '-i',
              mp4Path,
              '-frames:v',
              '1',
              '-vf',
              'scale=360:-2',
              '-q:v',
              '5',
              thumbPath,
            ],
            { timeout: 15_000 }
          );
        } catch {
          // Thumbnail optional — preview still plays MP4 directly
        }

        const stat = await fs.stat(mp4Path);
        const titleSlug = slugifyTitle(m.title);
        job.clipPaths.set(clipId, { mp4: mp4Path, srt: srtPath, thumb: thumbPath, titleSlug });

        job.clips.push({
          id: clipId,
          index: job.clips.length + 1,
          title: m.title,
          hookLine: m.hookLine,
          reason: m.reason,
          startTime: m.startTime,
          endTime: m.endTime,
          duration: Number(clipDuration.toFixed(2)),
          score: m.score,
          layoutUsed: chosenLayout,
          focalX: Number(tracking.focalX.toFixed(3)),
          leftX: tracking.leftX ? Number(tracking.leftX.toFixed(3)) : undefined,
          rightX: tracking.rightX ? Number(tracking.rightX.toFixed(3)) : undefined,
          speakerCount: tracking.speakerCount,
          trackingLabel:
            chosenLayout === 'blur'
              ? 'Centered 16:9 + blur backdrop'
              : chosenLayout === 'split'
                ? 'Dual-speaker auto-split'
                : tracking.trackingLabel,
          subtitlesBurned: actuallyBurned,
          segmentCount: clipSegments.length,
          exportQuality: job.exportQuality,
          fileSizeBytes: stat.size,
          videoUrl: `/api/auto-clip/jobs/${encodeURIComponent(job.jobId)}/clips/${encodeURIComponent(clipId)}/video`,
          thumbUrl: `/api/auto-clip/jobs/${encodeURIComponent(job.jobId)}/clips/${encodeURIComponent(clipId)}/thumb`,
          downloadUrl: `/api/auto-clip/jobs/${encodeURIComponent(job.jobId)}/clips/${encodeURIComponent(clipId)}/download`,
          srtUrl: `/api/auto-clip/jobs/${encodeURIComponent(job.jobId)}/clips/${encodeURIComponent(clipId)}/srt`,
          previewText: clipSegments.slice(0, 2).map((s) => s.text).join(' ').slice(0, 120),
        });

        emitJobUpdate(job);
      } catch (clipErr) {
        console.error(`[AutoClipper] Skipping failed clip ${clipId}:`, clipErr);
      }
    }

    if (job.clips.length === 0) {
      failJob(job, 'FFmpeg could not render clips from this video format. Try converting to standard MP4 (H.264/AAC) and re-uploading.');
      return;
    }

    setJobProgress(
      job,
      'completed',
      100,
      'Clips ready',
      `Exported ${job.clips.length} vertical 9:16 (1080×1920) MP4 clips.`
    );
  } catch (err) {
    if (job.cancelled) return;
    const formatted = deps.formatError(err);
    const stderr = (err as { stderr?: string }).stderr || '';
    const detail = stderr
      ? `${formatted.message}`
      : formatted.message;
    console.error(`[AutoClipper] Job ${jobId} failed:`, err);
    failJob(job, detail || 'Video processing failed. Please try another clip or format.');
  }
}

function enqueueJob(jobId: string, deps: AutoClipperDeps): void {
  jobQueue.push(jobId);
  drainQueue(deps);
}

function drainQueue(deps: AutoClipperDeps): void {
  while (activeWorkers < MAX_CONCURRENT_JOBS && jobQueue.length > 0) {
    const nextId = jobQueue.shift();
    if (!nextId) break;
    const job = jobs.get(nextId);
    if (!job || job.cancelled) continue;
    activeWorkers++;
    void processJob(nextId, deps).finally(() => {
      activeWorkers = Math.max(0, activeWorkers - 1);
      drainQueue(deps);
    });
  }
}

async function createJobDir(jobId: string): Promise<string> {
  await fs.mkdir(TEMP_ROOT, { recursive: true });
  const dir = path.join(TEMP_ROOT, jobId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

async function removeJob(jobId: string): Promise<boolean> {
  const job = jobs.get(jobId);
  if (!job) return false;
  job.cancelled = true;
  jobs.delete(jobId);
  const listeners = sseClients.get(jobId);
  if (listeners) {
    for (const res of listeners) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sseClients.delete(jobId);
  }
  await fs.rm(job.dir, { recursive: true, force: true }).catch(() => {});
  return true;
}

async function cleanupExpiredJobs(): Promise<void> {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.updatedAt > JOB_TTL_MS && job.status !== 'rendering' && job.status !== 'transcribing') {
      await removeJob(id);
    }
  }
  // Sweep orphaned directories on disk older than 2 hours
  try {
    const entries = await fs.readdir(TEMP_ROOT, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || jobs.has(entry.name)) continue;
      const fullPath = path.join(TEMP_ROOT, entry.name);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (stat && now - stat.mtimeMs > 2 * 60 * 60 * 1000) {
        await fs.rm(fullPath, { recursive: true, force: true }).catch(() => {});
      }
    }
  } catch {
    // TEMP_ROOT may not exist yet
  }
}

function getSafeClipPath(
  jobId: string,
  clipId: string,
  kind: 'mp4' | 'srt' | 'jpg'
): { filePath: string; downloadName: string } | null {
  if (!SAFE_ID_RE.test(jobId) || !SAFE_ID_RE.test(clipId)) return null;
  const job = jobs.get(jobId);
  if (!job) return null;
  const entry = job.clipPaths.get(clipId);
  if (!entry) return null;
  const rawPath = kind === 'mp4' ? entry.mp4 : kind === 'srt' ? entry.srt : entry.thumb;
  const filePath = path.resolve(rawPath);
  const expectedPrefix = path.resolve(job.dir) + path.sep;
  if (!filePath.startsWith(expectedPrefix)) return null;
  const downloadName = `clippeak-${entry.titleSlug}-9x16.${kind}`;
  return { filePath, downloadName };
}

async function downloadAuthorizedDirectUrl(
  rawUrl: string,
  destPath: string,
  isSafeExternalUrl: (u: string) => boolean,
  onProgress: (downloadedBytes: number, totalBytes: number) => void
): Promise<string> {
  let currentUrl = rawUrl;
  let response: globalThis.Response | null = null;

  for (let hop = 0; hop < 4; hop++) {
    if (!isSafeExternalUrl(currentUrl)) {
      throw new Error('Blocked unsafe or private network URL.');
    }
    const resp = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'ClipPeakStudio/1.0 (+authorized-direct-video-fetch)',
      },
      signal: AbortSignal.timeout(300_000),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) {
        throw new Error('Video URL returned an empty redirect.');
      }
      currentUrl = new URL(location, currentUrl).toString();
      const restricted = isRestrictedSocialWatchUrl(currentUrl);
      if (restricted) throw new Error(restricted);
      continue;
    }

    if (!resp.ok) {
      throw new Error(`Remote server returned HTTP ${resp.status} when downloading the video.`);
    }
    response = resp;
    break;
  }

  if (!response || !response.body) {
    throw new Error('Too many redirects or empty response when downloading video URL.');
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error(
      'That link returned a webpage instead of a direct video file. Please provide an authorized direct .mp4, .mov, .webm, or .mkv link, or upload the file.'
    );
  }

  const totalBytes = Number(response.headers.get('content-length') || 0);
  if (totalBytes > MAX_UPLOAD_BYTES) {
    throw new Error('Remote video exceeds the 1 GB processing limit.');
  }

  const fileStream = createWriteStream(destPath);
  let downloaded = 0;
  let lastEmit = 0;

  try {
    const nodeReadable = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
    for await (const chunk of nodeReadable) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      downloaded += buf.length;
      if (downloaded > MAX_UPLOAD_BYTES) {
        throw new Error('Remote video exceeds the 1 GB processing limit.');
      }
      if (!fileStream.write(buf)) {
        await new Promise<void>((resolve) => fileStream.once('drain', resolve));
      }
      const now = Date.now();
      if (now - lastEmit > 300) {
        lastEmit = now;
        onProgress(downloaded, totalBytes);
      }
    }
    await new Promise<void>((resolve, reject) => {
      fileStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
  } catch (err) {
    fileStream.destroy();
    await fs.unlink(destPath).catch(() => {});
    throw err;
  }

  if (downloaded < MIN_UPLOAD_BYTES) {
    await fs.unlink(destPath).catch(() => {});
    throw new Error('Downloaded file is too small to be a valid video.');
  }

  return contentType;
}

export function registerAutoClipperRoutes(app: Express, deps: AutoClipperDeps): void {
  // Periodic background cleanup of expired temp jobs
  const cleanupTimer = setInterval(() => {
    void cleanupExpiredJobs();
  }, 5 * 60 * 1000);
  cleanupTimer.unref?.();

  // Clean up abandoned chunked uploads along with expired jobs
  const sweepStaleUploads = () => {
    const now = Date.now();
    for (const [id, up] of pendingUploads.entries()) {
      if (now - up.updatedAt > JOB_TTL_MS) {
        pendingUploads.delete(id);
        void fs.rm(up.dir, { recursive: true, force: true }).catch(() => {});
      }
    }
  };

  app.get('/api/auto-clip/health', async (_req: Request, res: Response) => {
    const ffmpegBin = await resolveFfmpeg();
    const ffprobeOk = await hasFfprobe();
    res.json({
      ffmpegAvailable: Boolean(ffmpegBin),
      ffprobeAvailable: ffprobeOk,
      cobaltConfigured: Boolean(getCobaltBaseUrl(deps.isSafeExternalUrl)),
      maxUploadMb: Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
      chunkSizeBytes: CHUNK_SIZE_BYTES,
      maxAnalyzedMinutes: Math.round((AUDIO_CHUNK_SECONDS * MAX_AUDIO_CHUNKS) / 60),
      supportedExtensions: Array.from(ALLOWED_EXTENSIONS),
      outputResolution: '1080x1920',
      defaultExportQuality: 'high',
    });
  });

  // Chunked upload session init (supports up to 1 GB reliably on mobile & proxies)
  app.post('/api/auto-clip/upload/init', async (req: Request, res: Response) => {
    sweepStaleUploads();
    const ffmpegBin = await resolveFfmpeg();
    if (!ffmpegBin) {
      res.status(503).json({
        error: 'FFmpeg is not available on the server. Install FFmpeg to process clips.',
      });
      return;
    }

    const body = (req.body || {}) as {
      filename?: string;
      totalSize?: number;
      clipCount?: number;
      layoutMode?: string;
      exportQuality?: string;
      burnSubtitles?: boolean;
    };

    const sourceName = sanitizeFileName(String(body.filename || 'upload.mp4'));
    const ext = parseExtension(sourceName) || '.mp4';
    const totalSize = Number(body.totalSize || 0);

    if (!Number.isFinite(totalSize) || totalSize < MIN_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Selected video file is empty or too small.' });
      return;
    }
    if (totalSize > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'Video file exceeds the 1 GB limit.' });
      return;
    }

    const uploadId = `up_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const jobId = `ac_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const dir = await createJobDir(jobId);
    const sourcePath = path.join(dir, `source${ext}`);

    await fs.writeFile(sourcePath, Buffer.alloc(0));

    pendingUploads.set(uploadId, {
      uploadId,
      jobId,
      dir,
      sourcePath,
      sourceName,
      totalSize,
      receivedBytes: 0,
      clipCount: parseClipCount(body.clipCount),
      layoutMode: parseLayoutMode(body.layoutMode),
      exportQuality: parseExportQuality(body.exportQuality),
      burnSubtitles: parseBooleanFlag(body.burnSubtitles, true),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    res.status(201).json({
      uploadId,
      jobId,
      chunkSizeBytes: CHUNK_SIZE_BYTES,
      maxUploadMb: Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
    });
  });

  // Stream an individual binary slice straight to disk
  app.post('/api/auto-clip/upload/chunk', async (req: Request, res: Response) => {
    const uploadId = String(req.query.uploadId || '');
    const offset = Number(req.query.offset ?? -1);
    if (!SAFE_ID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session ID.' });
      return;
    }

    const session = pendingUploads.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found or expired. Please retry.' });
      return;
    }

    if (!Number.isFinite(offset) || offset < 0 || offset > session.totalSize) {
      res.status(400).json({ error: 'Invalid chunk byte offset.' });
      return;
    }

    // Handle safe idempotent retry of the already-written chunk
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > MAX_CHUNK_BYTES) {
      res.status(413).json({ error: 'Upload chunk exceeds allowed slice size.' });
      return;
    }
    if (offset < session.receivedBytes && contentLength > 0 && offset + contentLength <= session.receivedBytes) {
      req.resume();
      res.json({ receivedBytes: session.receivedBytes, duplicate: true });
      return;
    }
    if (offset !== session.receivedBytes) {
      req.resume();
      res.status(409).json({
        error: 'Upload offset mismatch. Please retry.',
        expectedOffset: session.receivedBytes,
      });
      return;
    }

    req.setTimeout(120_000);
    const tempChunkPath = path.join(session.dir, `chunk_${Date.now()}_${crypto.randomBytes(2).toString('hex')}.part`);

    try {
      let chunkBytes = 0;
      const ws = createWriteStream(tempChunkPath);
      req.on('data', (chunk: Buffer) => {
        chunkBytes += chunk.length;
        if (chunkBytes > MAX_CHUNK_BYTES || session.receivedBytes + chunkBytes > MAX_UPLOAD_BYTES) {
          ws.destroy(new Error('Chunk exceeds maximum allowed upload size (1 GB).'));
          req.destroy();
        }
      });

      await pipeline(req, ws);
      if (chunkBytes === 0) {
        await fs.unlink(tempChunkPath).catch(() => {});
        res.status(400).json({ error: 'Received an empty upload chunk.' });
        return;
      }

      const appendWs = createWriteStream(session.sourcePath, { flags: 'a' });
      await pipeline(createReadStream(tempChunkPath), appendWs);
      await fs.unlink(tempChunkPath).catch(() => {});

      session.receivedBytes += chunkBytes;
      session.updatedAt = Date.now();
      res.json({
        receivedBytes: session.receivedBytes,
        totalSize: session.totalSize,
      });
    } catch (err) {
      await fs.unlink(tempChunkPath).catch(() => {});
      const message = err instanceof Error ? err.message : 'Failed to store upload chunk.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auto-clip/upload/complete', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { uploadId?: string };
    const uploadId = String(body.uploadId || '');
    if (!SAFE_ID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session ID.' });
      return;
    }
    const session = pendingUploads.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found or expired.' });
      return;
    }

    try {
      const stat = await fs.stat(session.sourcePath);
      if (stat.size < MIN_UPLOAD_BYTES || stat.size < session.totalSize) {
        res.status(400).json({
          error: `Upload is incomplete (${stat.size} of ${session.totalSize} bytes received). Please retry.`,
        });
        return;
      }

      pendingUploads.delete(uploadId);

      const job: AutoClipJobInternal = {
        jobId: session.jobId,
        status: 'queued',
        progress: 2,
        stageLabel: 'Upload complete',
        message: 'Video uploaded losslessly. Starting analysis pipeline…',
        sourceName: session.sourceName,
        sourceType: 'upload',
        resolvedSourceKind: 'upload',
        sourceDuration: 0,
        sourceWidth: 0,
        sourceHeight: 0,
        analyzedDuration: 0,
        requestedClips: session.clipCount,
        layoutMode: session.layoutMode,
        exportQuality: session.exportQuality,
        burnSubtitles: session.burnSubtitles,
        transcriptSnippet: '',
        clips: [],
        error: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        dir: session.dir,
        sourcePath: session.sourcePath,
        hasAudio: true,
        cancelled: false,
        clipPaths: new Map(),
      };

      jobs.set(job.jobId, job);
      enqueueJob(job.jobId, deps);
      res.status(202).json(toPublicJob(job));
    } catch (err) {
      pendingUploads.delete(uploadId);
      await fs.rm(session.dir, { recursive: true, force: true }).catch(() => {});
      const message = err instanceof Error ? err.message : 'Failed to finalize video upload.';
      res.status(400).json({ error: message });
    }
  });

  // Raw streaming upload avoids loading large mobile videos into memory (kept up to 1 GB)
  app.post('/api/auto-clip/upload', async (req: Request, res: Response) => {
    req.setTimeout(15 * 60 * 1000);
    const ffmpegBin = await resolveFfmpeg();
    if (!ffmpegBin) {
      res.status(503).json({
        error: 'FFmpeg is not available on the server. Install FFmpeg to process clips.',
      });
      return;
    }

    const rawName = String(req.query.filename || req.headers['x-file-name'] || 'upload.mp4');
    const sourceName = sanitizeFileName(rawName);
    const ext = parseExtension(sourceName) || '.mp4';
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'Video file exceeds the 1 GB limit.' });
      return;
    }

    const clipCount = parseClipCount(req.query.clipCount);
    const layoutMode = parseLayoutMode(req.query.layoutMode);
    const exportQuality = parseExportQuality(req.query.exportQuality);
    const burnSubtitles = parseBooleanFlag(req.query.burnSubtitles, true);

    const jobId = `ac_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const dir = await createJobDir(jobId);
    const sourcePath = path.join(dir, `source${ext}`);

    try {
      let received = 0;
      const ws = createWriteStream(sourcePath);

      req.on('data', (chunk: Buffer) => {
        received += chunk.length;
        if (received > MAX_UPLOAD_BYTES) {
          ws.destroy(new Error('Video file exceeds the 1 GB limit.'));
          req.destroy();
        }
      });

      await pipeline(req, ws);

      if (received < MIN_UPLOAD_BYTES) {
        await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
        res.status(400).json({ error: 'Uploaded video file is empty or too small.' });
        return;
      }

      const job: AutoClipJobInternal = {
        jobId,
        status: 'queued',
        progress: 2,
        stageLabel: 'Upload complete',
        message: 'Video uploaded losslessly. Starting analysis pipeline…',
        sourceName,
        sourceType: 'upload',
        resolvedSourceKind: 'upload',
        sourceDuration: 0,
        sourceWidth: 0,
        sourceHeight: 0,
        analyzedDuration: 0,
        requestedClips: clipCount,
        layoutMode,
        exportQuality,
        burnSubtitles,
        transcriptSnippet: '',
        clips: [],
        error: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        dir,
        sourcePath,
        hasAudio: true,
        cancelled: false,
        clipPaths: new Map(),
      };

      jobs.set(jobId, job);
      enqueueJob(jobId, deps);
      res.status(202).json(toPublicJob(job));
    } catch (err) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      const message =
        err instanceof Error ? err.message : 'Failed to receive uploaded video file.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auto-clip/from-url', async (req: Request, res: Response) => {
    const ffmpegBin = await resolveFfmpeg();
    if (!ffmpegBin) {
      res.status(503).json({
        error: 'FFmpeg is not available on the server. Install FFmpeg to process clips.',
      });
      return;
    }

    const body = (req.body || {}) as {
      url?: string;
      clipCount?: number;
      layoutMode?: string;
      exportQuality?: string;
      burnSubtitles?: boolean;
    };
    const rawUrl = String(body.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Please paste an authorized video URL.' });
      return;
    }

    if (!deps.isSafeExternalUrl(rawUrl)) {
      res.status(400).json({
        error: 'Only public http:// or https:// video URLs are allowed.',
      });
      return;
    }

    const cobaltAvailable = Boolean(getCobaltBaseUrl(deps.isSafeExternalUrl));
    const restrictedMsg = isRestrictedSocialWatchUrl(rawUrl);
    const useCobalt = Boolean(restrictedMsg && cobaltAvailable);

    if (restrictedMsg && !useCobalt) {
      res.status(400).json({ error: restrictedMsg });
      return;
    }

    const normalized = useCobalt
      ? { url: rawUrl, kind: 'cobalt' as AutoClipSourceKind, label: 'Cobalt-resolved high-quality stream' }
      : normalizeAuthorizedCloudUrl(rawUrl);

    const clipCount = parseClipCount(body.clipCount);
    const layoutMode = parseLayoutMode(body.layoutMode);
    const exportQuality = parseExportQuality(body.exportQuality);
    const burnSubtitles = parseBooleanFlag(body.burnSubtitles, true);

    const parsed = new URL(normalized.url);
    const sourceName = sanitizeFileName(path.basename(parsed.pathname) || 'authorized-video.mp4');
    const ext = parseExtension(normalized.url) || '.mp4';

    const jobId = `ac_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const dir = await createJobDir(jobId);
    const sourcePath = path.join(dir, `source${ext}`);

    const job: AutoClipJobInternal = {
      jobId,
      status: 'downloading',
      progress: 3,
      stageLabel: useCobalt ? 'Resolving high-quality stream' : `Fetching ${normalized.label}`,
      message: useCobalt
        ? 'Requesting highest available video stream from your configured Cobalt server…'
        : 'Downloading original video stream directly to backend…',
      sourceName,
      sourceType: 'url',
      resolvedSourceKind: normalized.kind,
      sourceDuration: 0,
      sourceWidth: 0,
      sourceHeight: 0,
      analyzedDuration: 0,
      requestedClips: clipCount,
      layoutMode,
      exportQuality,
      burnSubtitles,
      transcriptSnippet: '',
      clips: [],
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      dir,
      sourcePath,
      hasAudio: true,
      cancelled: false,
      clipPaths: new Map(),
    };

    jobs.set(jobId, job);
    res.status(202).json(toPublicJob(job));

    void (async () => {
      try {
        let fetchTargetUrl = normalized.url;
        if (useCobalt) {
          const resolved = await resolveViaCobalt(rawUrl, deps.isSafeExternalUrl);
          fetchTargetUrl = resolved.downloadUrl;
          if (resolved.filename) {
            job.sourceName = sanitizeFileName(resolved.filename);
          }
          setJobProgress(
            job,
            'downloading',
            4,
            'Downloading original stream',
            'Streaming full-quality video directly from Cobalt to FFmpeg…'
          );
        }

        await downloadAuthorizedDirectUrl(
          fetchTargetUrl,
          sourcePath,
          deps.isSafeExternalUrl,
          (downloaded, total) => {
            if (job.cancelled) return;
            const mb = (downloaded / (1024 * 1024)).toFixed(1);
            const pct = total > 0 ? 4 + (downloaded / total) * 4 : 6;
            setJobProgress(
              job,
              'downloading',
              pct,
              useCobalt ? 'Downloading original stream' : 'Fetching authorized URL',
              total > 0
                ? `Downloaded ${mb} MB of ${(total / (1024 * 1024)).toFixed(1)} MB…`
                : `Downloaded ${mb} MB…`
            );
          }
        );
        if (job.cancelled) return;
        enqueueJob(jobId, deps);
      } catch (err) {
        if (job.cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Could not download the video from the provided URL.';
        failJob(job, message);
      }
    })();
  });

  app.get('/api/auto-clip/jobs/:jobId', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!SAFE_ID_RE.test(jobId)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Clipping job not found or expired.' });
      return;
    }
    res.json(toPublicJob(job));
  });

  app.get('/api/auto-clip/jobs/:jobId/stream', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!SAFE_ID_RE.test(jobId)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Clipping job not found or expired.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(toPublicJob(job))}\n\n`);
    if (job.status === 'completed' || job.status === 'failed') {
      res.end();
      return;
    }

    let listeners = sseClients.get(jobId);
    if (!listeners) {
      listeners = new Set();
      sseClients.set(jobId, listeners);
    }
    listeners.add(res);

    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(ping);
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(ping);
      const active = sseClients.get(jobId);
      if (active) {
        active.delete(res);
        if (active.size === 0) sseClients.delete(jobId);
      }
    });
  });

  app.get('/api/auto-clip/jobs/:jobId/clips/:clipId/thumb', async (req: Request, res: Response) => {
    const safe = getSafeClipPath(String(req.params.jobId || ''), String(req.params.clipId || ''), 'jpg');
    if (!safe) {
      res.status(404).end();
      return;
    }
    try {
      const stat = await fs.stat(safe.filePath);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      createReadStream(safe.filePath).pipe(res);
    } catch {
      res.status(404).end();
    }
  });

  // HTTP 206 Partial Content Range streaming for smooth mobile playback & scrubbing
  app.get('/api/auto-clip/jobs/:jobId/clips/:clipId/video', async (req: Request, res: Response) => {
    const safe = getSafeClipPath(String(req.params.jobId || ''), String(req.params.clipId || ''), 'mp4');
    if (!safe) {
      res.status(404).json({ error: 'Clip video not found.' });
      return;
    }

    try {
      const stat = await fs.stat(safe.filePath);
      const total = stat.size;
      const range = req.headers.range;

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=600');

      if (range) {
        const match = range.match(/bytes=(\d*)-(\d*)/);
        const start = match?.[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match?.[2] ? Number.parseInt(match[2], 10) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        const safeEnd = Math.min(end, total - 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${safeEnd}/${total}`);
        res.setHeader('Content-Length', String(safeEnd - start + 1));
        createReadStream(safe.filePath, { start, end: safeEnd }).pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(total));
      createReadStream(safe.filePath).pipe(res);
    } catch {
      res.status(404).json({ error: 'Clip video file is no longer available.' });
    }
  });

  app.get('/api/auto-clip/jobs/:jobId/clips/:clipId/download', async (req: Request, res: Response) => {
    const safe = getSafeClipPath(String(req.params.jobId || ''), String(req.params.clipId || ''), 'mp4');
    if (!safe) {
      res.status(404).json({ error: 'Clip MP4 not found.' });
      return;
    }
    try {
      const stat = await fs.stat(safe.filePath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${safe.downloadName}"`);
      createReadStream(safe.filePath).pipe(res);
    } catch {
      res.status(404).json({ error: 'Clip MP4 file is no longer available.' });
    }
  });

  app.get('/api/auto-clip/jobs/:jobId/clips/:clipId/srt', async (req: Request, res: Response) => {
    const safe = getSafeClipPath(String(req.params.jobId || ''), String(req.params.clipId || ''), 'srt');
    if (!safe) {
      res.status(404).json({ error: 'Clip subtitles not found.' });
      return;
    }
    try {
      const content = await fs.readFile(safe.filePath, 'utf8');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safe.downloadName}"`);
      res.send(content);
    } catch {
      res.status(404).json({ error: 'Clip subtitle file is no longer available.' });
    }
  });

  app.delete('/api/auto-clip/jobs/:jobId', async (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!SAFE_ID_RE.test(jobId)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const deleted = await removeJob(jobId);
    if (!deleted) {
      res.status(404).json({ error: 'Job not found or already deleted.' });
      return;
    }
    res.json({ deleted: true, jobId });
  });
}
