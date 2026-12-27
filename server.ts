import 'dotenv/config';
import express, { Request, Response } from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { registerAutoClipperRoutes } from './server/autoClipper.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription and TTS require v1beta
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return id && id.length >= 6 ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (parsed.pathname === '/watch') {
        return parsed.searchParams.get('v');
      }
      const match = parsed.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      if (match?.[2]) return match[2];
    }
    return null;
  } catch {
    return null;
  }
}

function extractVimeoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = parsed.pathname.match(/(?:\/video)?\/(\d{6,12})/);
      return m?.[1] || null;
    }
    return null;
  } catch {
    return null;
  }
}

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isDirectVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isHlsStreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return /\.m3u8(\?|#|$)/i.test(parsed.pathname) || rawUrl.toLowerCase().includes('.m3u8');
  } catch {
    return false;
  }
}

function detectLivePlatform(rawUrl: string): {
  platform: 'youtube' | 'twitch' | 'kick' | 'hls' | 'direct' | 'other';
  embedId?: string;
  channelName?: string;
} {
  if (isHlsStreamUrl(rawUrl)) return { platform: 'hls' };
  if (isDirectVideoUrl(rawUrl)) return { platform: 'direct' };

  const ytId = extractYouTubeId(rawUrl);
  if (ytId) return { platform: 'youtube', embedId: ytId };

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);

    if (host === 'twitch.tv' || host === 'm.twitch.tv') {
      if (parts[0] === 'videos' && parts[1]) {
        return { platform: 'twitch', embedId: `video:${parts[1]}` };
      }
      if (parts[0]) {
        return { platform: 'twitch', channelName: parts[0], embedId: parts[0] };
      }
    }

    if (host === 'kick.com') {
      if (parts[0]) {
        return { platform: 'kick', channelName: parts[0], embedId: parts[0] };
      }
    }
  } catch {
    // Ignore malformed URL
  }
  return { platform: 'other' };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const error = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };
  const numericStatus =
    typeof error?.status === 'number'
      ? error.status
      : typeof error?.statusCode === 'number'
        ? error.statusCode
        : typeof error?.code === 'number'
          ? error.code
          : typeof error?.error?.code === 'number'
            ? error.error.code
            : 500;
  const rawMessage = String(error?.message || error?.error?.message || 'An unexpected server error occurred.');
  return { status: numericStatus, message: rawMessage };
}

function isRateLimitOrTransientError(err: unknown): boolean {
  const { status, message } = getErrorStatusAndMessage(err);
  const upper = message.toUpperCase();
  return (
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('RATE_LIMIT') ||
    upper.includes('RATE LIMIT') ||
    upper.includes('TOO MANY REQUESTS') ||
    upper.includes('QUOTA') ||
    upper.includes('OVERLOADED') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('TEMPORARILY')
  );
}

function extractRetryDelayMs(err: unknown, attempt: number): number {
  const { message } = getErrorStatusAndMessage(err);
  const matchSec = message.match(/retry(?:\s+in|\s+after)?\s+([\d.]+)\s*s/i);
  if (matchSec?.[1]) {
    const parsed = Number(matchSec[1]) * 1000;
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(4_500, Math.max(800, Math.round(parsed + 200)));
    }
  }
  const base = [1_000, 2_200, 3_800][attempt] ?? 3_500;
  const jitter = Math.floor(Math.random() * 350);
  return Math.min(4_500, base + jitter);
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const shouldRetry = isRateLimitOrTransientError(err) && attempt < maxAttempts - 1;
      if (!shouldRetry) throw err;
      await sleep(extractRetryDelayMs(err, attempt));
    }
  }
  throw lastErr;
}

type TextInteractionParams = {
  system_instruction?: string;
  input: unknown;
  response_format?: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
};

async function createTextInteractionWithFallback(params: TextInteractionParams) {
  const models: Array<{ model: string; thinking_level: 'minimal' | 'low' | 'medium'; maxAttempts: number }> = [
    { model: 'gemini-helium', thinking_level: params.thinkingLevel || 'low', maxAttempts: 1 },
    { model: 'gemini-3.5-flash-lite', thinking_level: 'minimal', maxAttempts: 2 },
    { model: 'gemini-4-hydrogen', thinking_level: 'low', maxAttempts: 1 },
  ];

  const startedAt = Date.now();
  const MAX_TOTAL_MS = 28_000;
  let lastErr: unknown;

  for (const candidate of models) {
    if (lastErr && Date.now() - startedAt > MAX_TOTAL_MS) {
      break;
    }
    try {
      return await withRetry(
        () =>
          ai.interactions.create({
            model: candidate.model,
            system_instruction: params.system_instruction,
            input: params.input as string,
            response_format: params.response_format as
              | {
                  type: 'text';
                  mime_type?: 'application/json';
                  schema?: Record<string, unknown>;
                }
              | undefined,
            generation_config: { thinking_level: candidate.thinking_level },
            store: false,
          }),
        candidate.maxAttempts
      );
    } catch (err) {
      lastErr = err;
      // Only fall back to next model on rate-limit, quota, or transient availability errors
      if (!isRateLimitOrTransientError(err)) {
        throw err;
      }
      console.info(
        `[ClipPeak] Switching from ${candidate.model} to fallback model after rate-limit/transient error.`
      );
    }
  }
  throw lastErr;
}

// Circuit-breaker cooldown so we skip redundant grounding calls while upstream quota is tight
let groundingCooldownUntil = 0;

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseIsoDurationSeconds(raw: string): number {
  const m = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

async function fetchPageMetadata(rawUrl: string): Promise<{
  title: string;
  description: string;
  durationSeconds: number;
}> {
  if (!isSafeExternalUrl(rawUrl)) {
    return { title: '', description: '', durationSeconds: 0 };
  }
  try {
    const resp = await fetch(rawUrl, {
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ClipPeakStudio/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !ct.includes('text/html')) {
      return { title: '', description: '', durationSeconds: 0 };
    }
    const html = (await resp.text()).slice(0, 65_000);
    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
      html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
      '';
    const desc =
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      '';
    const isoDur =
      html.match(/itemprop=["']duration["'][^>]+content=["'](PT[^"']+)["']/i)?.[1] || '';
    return {
      title: decodeBasicEntities(ogTitle).slice(0, 180),
      description: decodeBasicEntities(desc).slice(0, 600),
      durationSeconds: isoDur ? parseIsoDurationSeconds(isoDur) : 0,
    };
  } catch {
    return { title: '', description: '', durationSeconds: 0 };
  }
}

// Simple in-memory TTL cache to prevent repeated calls from burning API quota
const CACHE_TTL_MS = 20 * 60 * 1000;
const CACHE_MAX_ENTRIES = 120;
const responseCache = new Map<string, { expiresAt: number; data: unknown }>();

function cacheKey(prefix: string, raw: string): string {
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
  return `${prefix}:${hash}`;
}

function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached(key: string, data: unknown): void {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of responseCache.entries()) {
      if (now > v.expiresAt) responseCache.delete(k);
    }
    if (responseCache.size >= CACHE_MAX_ENTRIES) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

function formatError(err: unknown): { status: number; message: string } {
  const { status: rawStatus, message: rawMessage } = getErrorStatusAndMessage(err);
  const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: 401,
      message: 'API key missing ya invalid hai. AI Studio me Settings > Secrets check karein.',
    };
  }
  if (isRateLimitOrTransientError(err) || rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message:
        'API rate limit ya free-tier quota temporarily exhaust ho gaya hai (auto-retry & fallback models try kiye gaye). 30–60 sec baad retry karein, ya Settings > Secrets me billing-enabled key check karein.',
    };
  }
  return { status, message: rawMessage };
}

function safeJsonParse<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match =
      trimmed.match(/```json\s*([\s\S]*?)\s*```/) || trimmed.match(/([\{\[][\s\S]*[\}\]])/);
    if (match?.[1]) {
      try {
        return JSON.parse(match[1]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    channel: { type: 'string' },
    durationSeconds: { type: 'number' },
    summary: { type: 'string' },
    sourceLanguage: { type: 'string' },
    sourceLanguageCode: { type: 'string' },
    engagementCurve: {
      type: 'array',
      items: { type: 'number' },
      description: '48 integers from 10 to 100 showing audience retention / peak energy curve across the video timeline.',
    },
    clips: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          startTime: { type: 'number' },
          endTime: { type: 'number' },
          peakScore: { type: 'number' },
          hookLine: { type: 'string' },
          reason: { type: 'string' },
          focalX: {
            type: 'number',
            description: 'Horizontal framing focus percentage from 15 to 85 where the main speaker or action is positioned in the 16:9 frame.',
          },
          transcript: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                start: { type: 'number' },
                end: { type: 'number' },
                text: { type: 'string' },
              },
              required: ['start', 'end', 'text'],
            },
          },
        },
        required: [
          'id',
          'title',
          'startTime',
          'endTime',
          'peakScore',
          'hookLine',
          'reason',
          'focalX',
          'transcript',
        ],
      },
    },
  },
  required: [
    'title',
    'channel',
    'durationSeconds',
    'summary',
    'sourceLanguage',
    'sourceLanguageCode',
    'engagementCurve',
    'clips',
  ],
};

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function normalizeAnalysis(
  raw: Record<string, unknown>,
  defaultTitle: string,
  defaultChannel: string,
  defaultDuration: number,
  maxClips = 15
) {
  const duration = Math.max(15, Math.round(Number(raw.durationSeconds) || defaultDuration || 180));
  const rawCurve = Array.isArray(raw.engagementCurve) ? raw.engagementCurve : [];
  const engagementCurve = Array.from({ length: 48 }, (_, idx) => {
    const val = Number(rawCurve[idx]);
    if (Number.isFinite(val)) return Math.round(clampNumber(val, 8, 100));
    return 35;
  });

  const safeCap = Math.round(clampNumber(maxClips, 1, 20));
  const rawClips = Array.isArray(raw.clips) ? raw.clips : [];
  const clips = rawClips.slice(0, safeCap).map((c, idx) => {
    const clip = (c || {}) as Record<string, unknown>;
    const startRaw = Number(clip.startTime);
    const endRaw = Number(clip.endTime);
    const startTime = clampNumber(Number.isFinite(startRaw) ? startRaw : idx * 30, 0, Math.max(0, duration - 10));
    const endTime = clampNumber(
      Number.isFinite(endRaw) && endRaw > startTime + 5 ? endRaw : startTime + 30,
      startTime + 5,
      duration
    );
    const rawSegs = Array.isArray(clip.transcript) ? clip.transcript : [];
    const transcript = rawSegs
      .map((s) => {
        const seg = (s || {}) as Record<string, unknown>;
        const text = String(seg.text || '').trim();
        if (!text) return null;
        return {
          start: clampNumber(Number(seg.start) || startTime, startTime, endTime),
          end: clampNumber(Number(seg.end) || startTime + 3, startTime, endTime),
          text,
        };
      })
      .filter((x): x is { start: number; end: number; text: string } => x !== null);

    return {
      id: String(clip.id || `clip-${idx + 1}`),
      title: String(clip.title || `Peak Moment ${idx + 1}`),
      startTime: Math.round(startTime),
      endTime: Math.round(endTime),
      peakScore: Math.round(clampNumber(Number(clip.peakScore) || 86, 50, 99)),
      hookLine: String(clip.hookLine || ''),
      reason: String(clip.reason || 'High-energy hook and strong retention moment.'),
      focalX: Math.round(clampNumber(Number(clip.focalX) || 50, 15, 85)),
      transcript,
    };
  });

  // Ensure the engagement curve visually peaks around the detected clips
  for (const clip of clips) {
    const centerFrac = (clip.startTime + clip.endTime) / 2 / duration;
    const centerIdx = Math.round(clampNumber(centerFrac * 47, 0, 47));
    engagementCurve[centerIdx] = Math.max(engagementCurve[centerIdx], clip.peakScore);
  }

  return {
    title: String(raw.title || defaultTitle),
    channel: String(raw.channel || defaultChannel),
    durationSeconds: duration,
    summary: String(raw.summary || 'AI-identified high-retention peak moments ready for 9:16 clipping.'),
    sourceLanguage: String(raw.sourceLanguage || 'English'),
    sourceLanguageCode: String(raw.sourceLanguageCode || 'en'),
    engagementCurve,
    clips,
  };
}

const app = express();
app.use(express.json({ limit: '50mb' }));

// Convert rendered WebM buffer into H.264/AAC MP4 via native FFmpeg
app.post(
  '/api/convert-mp4',
  express.raw({ type: ['video/webm', 'application/octet-stream'], limit: '90mb' }),
  async (req: Request, res: Response) => {
    const rawBuf = req.body as Buffer;
    if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 100) {
      res.status(400).json({ error: 'Invalid or empty video payload.' });
      return;
    }

    const jobId = crypto.randomBytes(8).toString('hex');
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `clippeak_in_${jobId}.webm`);
    const outputPath = path.join(tmpDir, `clippeak_out_${jobId}.mp4`);

    try {
      await fs.writeFile(inputPath, rawBuf);
      await new Promise<void>((resolve, reject) => {
        execFile(
          'ffmpeg',
          [
            '-y',
            '-i',
            inputPath,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '22',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            outputPath,
          ],
          { timeout: 120_000 },
          (err, _stdout, stderr) => {
            if (err) {
              reject(new Error(stderr?.slice(-400) || err.message || 'FFmpeg conversion failed.'));
              return;
            }
            resolve();
          }
        );
      });

      const mp4Buffer = await fs.readFile(outputPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(mp4Buffer.length));
      res.send(mp4Buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MP4 conversion failed.';
      res.status(500).json({ error: msg });
    } finally {
      await fs.unlink(inputPath).catch(() => {});
      await fs.unlink(outputPath).catch(() => {});
    }
  }
);

// Helper to run ffprobe JSON on a local file path
function probeMediaFile(filePath: string): Promise<{
  width: number;
  height: number;
  duration: number;
  videoCodec: string;
  subtitleStreams: Array<{ index: number; codec: string; language?: string; title?: string }>;
}> {
  return new Promise((resolve, reject) => {
    execFile(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_streams', '-show_format', filePath],
      { timeout: 30_000 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.slice(-300) || err.message || 'ffprobe failed.'));
          return;
        }
        try {
          const parsed = JSON.parse(stdout) as {
            streams?: Array<{
              index: number;
              codec_type?: string;
              codec_name?: string;
              width?: number;
              height?: number;
              tags?: { language?: string; title?: string };
            }>;
            format?: { duration?: string };
          };
          const streams = parsed.streams || [];
          const vid = streams.find((s) => s.codec_type === 'video');
          const subs = streams
            .filter((s) => s.codec_type === 'subtitle')
            .map((s) => ({
              index: s.index,
              codec: s.codec_name || 'unknown',
              language: s.tags?.language,
              title: s.tags?.title,
            }));
          resolve({
            width: Number(vid?.width) || 1280,
            height: Number(vid?.height) || 720,
            duration: Number(parsed.format?.duration) || 0,
            videoCodec: vid?.codec_name || 'unknown',
            subtitleStreams: subs,
          });
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );
  });
}

// Inspect embedded soft subtitle tracks & native resolution/codec of an uploaded video
app.post(
  '/api/probe-subtitles',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '160mb' }),
  async (req: Request, res: Response) => {
    const rawBuf = req.body as Buffer;
    if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 100) {
      res.status(400).json({ error: 'Please upload a valid video file.' });
      return;
    }

    const jobId = crypto.randomBytes(8).toString('hex');
    const rawExt = String(req.query.ext || 'mp4').replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'mp4';
    const inputPath = path.join(os.tmpdir(), `clippeak_probe_${jobId}.${rawExt}`);
    try {
      await fs.writeFile(inputPath, rawBuf);
      const info = await probeMediaFile(inputPath);
      res.json(info);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to inspect video streams.',
      });
    } finally {
      await fs.unlink(inputPath).catch(() => {});
    }
  }
);

// Use Gemini Vision to auto-locate burned-in caption bounding box on a video frame
app.post('/api/detect-caption-box', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Missing video frame image for caption detection.' });
      return;
    }

    const interaction = await createTextInteractionWithFallback({
      system_instruction:
        'You detect burned-in / hardcoded subtitle or caption regions inside video frames. Return JSON with normalized percentage coordinates (0..100) covering ALL visible subtitle/caption text with a small generous padding margin so text is cleanly covered. If no captions are visible, set found: false and provide a typical bottom subtitle box.',
      input: [
        {
          type: 'image',
          mime_type: mimeType || 'image/jpeg',
          data: imageBase64,
        },
        {
          type: 'text',
          text: 'Locate the burned-in subtitle or caption text region in this frame. Return x, y (top-left % of frame), width, height (% of frame), and found boolean.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            found: { type: 'boolean' },
            x: { type: 'number' },
            y: { type: 'number' },
            width: { type: 'number' },
            height: { type: 'number' },
          },
          required: ['found', 'x', 'y', 'width', 'height'],
        },
      },
      thinkingLevel: 'low',
    });

    const parsed = safeJsonParse<{
      found?: boolean;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }>(interaction.output_text, {});

    const x = clampNumber(Number(parsed.x) || 10, 1, 90);
    const y = clampNumber(Number(parsed.y) || 74, 1, 90);
    const width = clampNumber(Number(parsed.width) || 80, 5, 98 - x);
    const height = clampNumber(Number(parsed.height) || 16, 4, 98 - y);

    res.json({
      found: Boolean(parsed.found),
      region: {
        id: `auto-${Date.now()}`,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        width: Math.round(width * 10) / 10,
        height: Math.round(height * 10) / 10,
        label: parsed.found ? 'AI Detected Captions' : 'Default Subtitle Area',
      },
    });
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

// Remove embedded soft subtitles (100% lossless stream copy) OR burned-in captions (FFmpeg delogo + CRF 15 high quality + copied audio)
app.post(
  '/api/remove-captions',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '160mb' }),
  async (req: Request, res: Response) => {
    const rawBuf = req.body as Buffer;
    if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 100) {
      res.status(400).json({ error: 'Invalid or empty video upload.' });
      return;
    }

    const mode = req.query.mode === 'soft' ? 'soft' : 'hard';
    const quality = req.query.quality === 'balanced' ? 'balanced' : 'lossless';
    const rawExt = String(req.query.ext || 'mp4').replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'mp4';

    const jobId = crypto.randomBytes(8).toString('hex');
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `clippeak_clean_in_${jobId}.${rawExt}`);
    const outExt = mode === 'soft' && rawExt === 'mkv' ? 'mkv' : 'mp4';
    const outputPath = path.join(tmpDir, `clippeak_clean_out_${jobId}.${outExt}`);

    try {
      await fs.writeFile(inputPath, rawBuf);
      const info = await probeMediaFile(inputPath);

      let ffmpegArgs: string[] = [];

      if (mode === 'soft') {
        // Pure lossless stream copy: removes all soft subtitle tracks with ZERO re-encoding
        ffmpegArgs = [
          '-y',
          '-i',
          inputPath,
          '-map',
          '0',
          '-map',
          '-0:s',
          '-c',
          'copy',
          ...(outExt === 'mp4' ? ['-movflags', '+faststart'] : []),
          outputPath,
        ];
      } else {
        // Burned-in caption removal via FFmpeg delogo interpolation + visually lossless CRF 15 + copied audio
        let parsedRegions: Array<{ x: number; y: number; width: number; height: number }> = [];
        try {
          const rawRegions = JSON.parse(String(req.query.regions || '[]'));
          if (Array.isArray(rawRegions)) parsedRegions = rawRegions;
        } catch {
          parsedRegions = [];
        }

        if (parsedRegions.length === 0) {
          res.status(400).json({ error: 'Select at least one caption box region to remove.' });
          return;
        }

        const fw = Math.max(16, info.width);
        const fh = Math.max(16, info.height);
        const filters = parsedRegions.slice(0, 4).map((r) => {
          const x = Math.round(clampNumber((Number(r.x) / 100) * fw, 2, fw - 12));
          const y = Math.round(clampNumber((Number(r.y) / 100) * fh, 2, fh - 12));
          const w = Math.round(clampNumber((Number(r.width) / 100) * fw, 8, fw - x - 2));
          const h = Math.round(clampNumber((Number(r.height) / 100) * fh, 8, fh - y - 2));
          return `delogo=x=${x}:y=${y}:w=${w}:h=${h}`;
        });

        const crf = quality === 'lossless' ? '15' : '18';
        ffmpegArgs = [
          '-y',
          '-i',
          inputPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a?',
          '-vf',
          filters.join(','),
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          crf,
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          outputPath,
        ];
      }

      await new Promise<void>((resolve, reject) => {
        execFile('ffmpeg', ffmpegArgs, { timeout: 180_000 }, (err, _stdout, stderr) => {
          if (err) {
            reject(
              new Error(
                stderr?.slice(-450) || err.message || 'FFmpeg caption removal failed.'
              )
            );
            return;
          }
          resolve();
        });
      });

      const outBuf = await fs.readFile(outputPath);
      res.setHeader('Content-Type', outExt === 'mkv' ? 'video/x-matroska' : 'video/mp4');
      res.setHeader('Content-Length', String(outBuf.length));
      res.setHeader('X-Clean-Mode', mode);
      res.setHeader('X-Output-Ext', outExt);
      res.send(outBuf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to remove captions from video.',
      });
    } finally {
      await fs.unlink(inputPath).catch(() => {});
      await fs.unlink(outputPath).catch(() => {});
    }
  }
);

interface TimedSegment {
  start: number;
  end: number;
  text: string;
}

function parseTimestampToken(raw: string): number {
  const parts = raw.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function splitSegmentIntoShortCaptions(seg: TimedSegment, maxWords = 5): TimedSegment[] {
  const words = seg.text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return [seg];
  const dur = Math.max(0.4, seg.end - seg.start);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += maxWords) {
    chunks.push(words.slice(i, i + maxWords).join(' '));
  }
  const totalWords = words.length;
  let cursor = seg.start;
  return chunks.map((chunk, idx) => {
    const wCount = chunk.split(/\s+/).filter(Boolean).length;
    const sliceDur = idx === chunks.length - 1 ? seg.end - cursor : (wCount / totalWords) * dur;
    const start = Number(cursor.toFixed(2));
    const end = Number(Math.min(seg.end, cursor + Math.max(0.35, sliceDur)).toFixed(2));
    cursor = end;
    return { start, end: Math.max(start + 0.3, end), text: chunk };
  });
}

function parseTimestampedTranscript(
  rawText: string,
  offsetSeconds = 0,
  chunkDurationSeconds = 0
): { text: string; segments: TimedSegment[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: TimedSegment[] = [];
  const lineRegex =
    /^[\[\(]?(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\s*(?:-|–|—|-->|to)\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)[\]\)]?\s*[:\-–]?\s*(.+)$/i;

  for (const line of lines) {
    const m = line.match(lineRegex);
    if (!m) continue;
    const start = parseTimestampToken(m[1]) + offsetSeconds;
    const rawEnd = parseTimestampToken(m[2]) + offsetSeconds;
    const end = rawEnd > start + 0.25 ? rawEnd : start + 2.5;
    const text = m[3].trim();
    if (!text) continue;
    parsed.push(...splitSegmentIntoShortCaptions({ start, end, text }, 5));
  }

  // Fallback if model returned plain untimestamped text
  if (parsed.length === 0 && rawText.trim()) {
    const cleanText = rawText.replace(/\[\d{1,2}:\d{2}[^\]]*\]/g, '').trim();
    const sentences = cleanText
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const allUnits = sentences.length > 0 ? sentences : [cleanText];
    const totalWords = allUnits.reduce((sum, s) => sum + s.split(/\s+/).filter(Boolean).length, 0) || 1;
    const totalDur = chunkDurationSeconds > 2 ? chunkDurationSeconds : Math.max(8, totalWords / 2.4);
    let cursor = offsetSeconds;
    for (let i = 0; i < allUnits.length; i++) {
      const s = allUnits[i];
      const wCount = s.split(/\s+/).filter(Boolean).length || 1;
      const dur =
        i === allUnits.length - 1
          ? Math.max(0.8, offsetSeconds + totalDur - cursor)
          : (wCount / totalWords) * totalDur;
      const seg: TimedSegment = {
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: s,
      };
      parsed.push(...splitSegmentIntoShortCaptions(seg, 5));
      cursor += dur;
    }
    return { text: cleanText, segments: parsed };
  }

  return {
    text: parsed.map((s) => s.text).join(' '),
    segments: parsed,
  };
}

async function transcribeAudioWithTimestamps(
  audioBase64: string,
  audioMimeType: string,
  offsetSeconds: number,
  durationSeconds: number
): Promise<{ text: string; segments: TimedSegment[] }> {
  const transcribeInteraction = await withRetry(
    () =>
      audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: audioMimeType || 'audio/wav',
          },
          {
            type: 'text',
            text: [
              'Transcribe EVERY spoken word verbatim in the EXACT original language spoken (keep Hindi/Hinglish/English exactly as spoken — do NOT translate, summarize, or invent words).',
              'Format EACH short spoken phrase (3 to 7 words) on its own line with exact timestamps relative to the start of this audio clip:',
              '[00:00 - 00:03] First spoken phrase',
              '[00:03 - 00:06] Next spoken phrase',
              'If there is silence, skip the silent seconds and jump to the next timestamp when speech resumes.',
            ].join('\n'),
          },
        ],
        store: false,
      }),
    3
  );

  return parseTimestampedTranscript(
    transcribeInteraction.output_text?.trim() || '',
    offsetSeconds,
    durationSeconds
  );
}

// Transcribe an individual chunk of a long uploaded video (for 5–60+ minute full-length transcription)
app.post('/api/transcribe-chunk', async (req: Request, res: Response) => {
  try {
    const { audioBase64, audioMimeType, chunkIndex, offsetSeconds, durationSeconds } = req.body as {
      audioBase64?: string;
      audioMimeType?: string;
      chunkIndex?: number;
      offsetSeconds?: number;
      durationSeconds?: number;
    };

    if (!audioBase64 || typeof audioBase64 !== 'string' || audioBase64.length < 100) {
      res.json({
        text: '',
        segments: [],
        chunkIndex: Number(chunkIndex) || 0,
        offsetSeconds: Number(offsetSeconds) || 0,
      });
      return;
    }

    const offset = Number(offsetSeconds) || 0;
    const dur = Number(durationSeconds) || 240;
    const transcribed = await transcribeAudioWithTimestamps(
      audioBase64,
      audioMimeType || 'audio/wav',
      offset,
      dur
    );

    res.json({
      text: transcribed.text,
      segments: transcribed.segments,
      chunkIndex: Number(chunkIndex) || 0,
      offsetSeconds: offset,
    });
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

// Instant zero-quota link preview metadata so pasted URLs render immediately before clipping starts
app.get('/api/preview-link', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !isValidHttpUrl(rawUrl)) {
      res.status(400).json({ error: 'Please paste a valid http:// or https:// video URL.' });
      return;
    }

    const previewKey = cacheKey('preview', rawUrl.toLowerCase());
    const cachedPreview = getCached<Record<string, unknown>>(previewKey);
    if (cachedPreview) {
      res.json(cachedPreview);
      return;
    }

    const youtubeId = extractYouTubeId(rawUrl);
    const vimeoId = extractVimeoId(rawUrl);
    const detected = detectLivePlatform(rawUrl);
    const isDirect = isDirectVideoUrl(rawUrl);
    const isHls = isHlsStreamUrl(rawUrl);
    const isLive =
      /\/live(\/|$|\?)/i.test(rawUrl) ||
      detected.platform === 'twitch' ||
      detected.platform === 'kick' ||
      isHls;

    let title = '';
    let channel = detected.channelName || '';
    let thumbnailUrl = '';
    let durationSeconds = 0;

    if (youtubeId) {
      thumbnailUrl = `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (oembedRes.ok) {
          const data = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          title = data.title || '';
          channel = data.author_name || channel;
          if (data.thumbnail_url) thumbnailUrl = data.thumbnail_url;
        }
      } catch {
        // Fallback to page metadata below
      }
    }

    if (vimeoId && !title) {
      try {
        const oembedRes = await fetch(
          `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(rawUrl)}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (oembedRes.ok) {
          const data = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
            duration?: number;
          };
          title = data.title || '';
          channel = data.author_name || channel;
          thumbnailUrl = data.thumbnail_url || '';
          durationSeconds = Number(data.duration) || 0;
        }
      } catch {
        // Fallback to page metadata below
      }
    }

    if (!title && !isDirect && !isHls) {
      const meta = await fetchPageMetadata(rawUrl);
      title = meta.title;
      durationSeconds = durationSeconds || meta.durationSeconds;
    }

    const platform = vimeoId ? 'vimeo' : detected.platform;
    let hostLabel = '';
    try {
      hostLabel = new URL(rawUrl).hostname.replace(/^www\./, '');
    } catch {
      hostLabel = 'video';
    }

    const payload = {
      url: rawUrl,
      title:
        title ||
        (detected.channelName
          ? `${detected.channelName} Live`
          : isDirect
            ? rawUrl.split('/').pop()?.split('?')[0] || 'Direct Video'
            : hostLabel),
      channel: channel || hostLabel,
      thumbnailUrl: thumbnailUrl || undefined,
      durationSeconds,
      youtubeId,
      vimeoId,
      isDirectVideo: isDirect,
      isHlsStream: isHls,
      isLive,
      platform,
      embedId: detected.embedId,
      channelName: detected.channelName,
    };

    setCached(previewKey, payload);
    res.json(payload);
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

const ALLOWED_COBALT_QUALITIES = new Set(['max', '2160', '1440', '1080', '720', '480', '360']);
const ALLOWED_COBALT_MODES = new Set(['auto', 'audio', 'mute']);
const ALLOWED_COBALT_AUDIO_FORMATS = new Set(['best', 'mp3', 'ogg', 'wav', 'opus']);

app.post('/api/cobalt/download', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      url?: string;
      videoQuality?: string;
      downloadMode?: string;
      audioFormat?: string;
    };
    const mediaUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!mediaUrl || !isSafeExternalUrl(mediaUrl)) {
      res.status(400).json({ error: 'Please provide a valid public video URL.' });
      return;
    }

    const cobaltBase = (process.env.COBALT_API_URL || '').trim().replace(/\/+$/, '');
    if (!cobaltBase || !isSafeExternalUrl(cobaltBase)) {
      res.status(503).json({
        status: 'not_configured',
        error:
          'Cobalt downloader server is not configured yet. Add COBALT_API_URL (your self-hosted imputnet/cobalt URL) and optional COBALT_API_KEY in server secrets.',
      });
      return;
    }

    const videoQuality =
      body.videoQuality && ALLOWED_COBALT_QUALITIES.has(String(body.videoQuality))
        ? String(body.videoQuality)
        : '720';
    const downloadMode =
      body.downloadMode && ALLOWED_COBALT_MODES.has(body.downloadMode)
        ? body.downloadMode
        : 'auto';
    const audioFormat =
      body.audioFormat && ALLOWED_COBALT_AUDIO_FORMATS.has(body.audioFormat)
        ? body.audioFormat
        : 'mp3';

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    const cobaltKey = (process.env.COBALT_API_KEY || '').trim();
    if (cobaltKey) {
      headers.Authorization = `Api-Key ${cobaltKey}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let cobaltRes: globalThis.Response;
    try {
      cobaltRes = await fetch(`${cobaltBase}/`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: mediaUrl,
          videoQuality,
          downloadMode,
          audioFormat,
          filenameStyle: 'basic',
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    const rawText = await cobaltRes.text();
    let parsed: {
      status?: string;
      url?: string;
      filename?: string;
      picker?: Array<{ type?: string; url?: string; thumb?: string }>;
      error?: { code?: string; context?: unknown } | string;
    } = {};
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch {
      res.status(502).json({
        error: `Cobalt server returned an unexpected response (HTTP ${cobaltRes.status}). Check COBALT_API_URL.`,
      });
      return;
    }

    if (!cobaltRes.ok || parsed.status === 'error') {
      const code =
        typeof parsed.error === 'string'
          ? parsed.error
          : parsed.error?.code || `HTTP ${cobaltRes.status}`;
      res.status(cobaltRes.status >= 400 && cobaltRes.status < 500 ? cobaltRes.status : 502).json({
        error: `Cobalt could not fetch this video (${code}).`,
      });
      return;
    }

    if ((parsed.status === 'redirect' || parsed.status === 'tunnel') && parsed.url) {
      if (!isValidHttpUrl(parsed.url)) {
        res.status(502).json({ error: 'Cobalt returned an invalid download URL.' });
        return;
      }
      res.json({
        status: parsed.status,
        url: parsed.url,
        filename: typeof parsed.filename === 'string' && parsed.filename ? parsed.filename : 'video.mp4',
      });
      return;
    }

    if (parsed.status === 'picker' && Array.isArray(parsed.picker)) {
      const items = parsed.picker
        .filter((item) => typeof item?.url === 'string' && isValidHttpUrl(item.url))
        .map((item, idx) => ({
          type: item.type || 'video',
          url: item.url as string,
          thumb: typeof item.thumb === 'string' && isValidHttpUrl(item.thumb) ? item.thumb : undefined,
          filename: `media_${idx + 1}.${item.type === 'photo' ? 'jpg' : 'mp4'}`,
        }));
      if (items.length === 0) {
        res.status(502).json({ error: 'Cobalt picker did not return any valid download links.' });
        return;
      }
      res.json({ status: 'picker', items });
      return;
    }

    if (parsed.status === 'local-processing') {
      res.status(422).json({
        error:
          'This Cobalt instance enforces local-processing mode. Configure redirect/tunnel mode on your Cobalt server.',
      });
      return;
    }

    res.status(502).json({ error: 'Unsupported response returned by Cobalt server.' });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      res.status(504).json({ error: 'Cobalt server timed out. Please try again.' });
      return;
    }
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

async function resolveYtDlpBinary(): Promise<string | null> {
  const candidates = [
    (process.env.YTDLP_BIN || '').trim(),
    path.join(__dirname, 'bin', 'yt-dlp'),
    path.join(__dirname, 'yt-dlp'),
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
    'yt-dlp',
  ].filter(Boolean);

  for (const bin of candidates) {
    const ok = await new Promise<boolean>((resolve) => {
      execFile(bin, ['--version'], { timeout: 5_000 }, (err) => {
        resolve(!err);
      });
    });
    if (ok) return bin;
  }
  return null;
}

function runExecFile(
  bin: string,
  args: string[],
  timeoutMs: number
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || stdout || err.message || 'Command failed').trim();
          reject(new Error(detail.slice(-400)));
          return;
        }
        resolve({ stdout: stdout || '', stderr: stderr || '' });
      }
    );
  });
}

function formatSectionTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

app.post('/api/ytdlp/export-clip', async (req: Request, res: Response) => {
  const tmpId = crypto.randomBytes(6).toString('hex');
  const tmpDir = os.tmpdir();
  const downloadedBase = path.join(tmpDir, `clippeak_dl_${tmpId}`);
  const downloadedMp4 = `${downloadedBase}.mp4`;
  const outputMp4 = path.join(tmpDir, `clippeak_9x16_${tmpId}.mp4`);

  const cleanup = async () => {
    await Promise.all([
      fs.unlink(downloadedMp4).catch(() => {}),
      fs.unlink(outputMp4).catch(() => {}),
    ]);
  };

  try {
    const body = (req.body || {}) as {
      url?: string;
      startTime?: number;
      endTime?: number;
      layoutMode?: 'crop' | 'blur' | 'split';
      focalX?: number;
      leftX?: number;
      rightX?: number;
      title?: string;
    };

    const mediaUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!mediaUrl || !isSafeExternalUrl(mediaUrl)) {
      res.status(400).json({ error: 'Please provide a valid public video URL.' });
      return;
    }

    const ytDlpBin = await resolveYtDlpBinary();
    if (!ytDlpBin) {
      res.status(503).json({
        status: 'ytdlp_missing',
        error:
          'yt-dlp is not installed on this server runtime. On your self-hosted server/VPS run `bash scripts/install-ytdlp.sh` (or set YTDLP_BIN), or download the video on your phone and tap "Attach Source Video to Export MP4" above.',
      });
      return;
    }

    const startTime = Math.max(0, Math.floor(Number(body.startTime) || 0));
    const rawEnd = Math.max(startTime + 2, Math.ceil(Number(body.endTime) || startTime + 30));
    const endTime = Math.min(startTime + 90, rawEnd); // clamp max 90s per clip
    const duration = Math.max(2, endTime - startTime);
    const layoutMode =
      body.layoutMode === 'blur' || body.layoutMode === 'split' ? body.layoutMode : 'crop';
    const focalFrac = clampNumber((Number(body.focalX) || 50) / 100, 0.12, 0.88).toFixed(3);
    const leftFrac = clampNumber((Number(body.leftX) || 26) / 100, 0.1, 0.48).toFixed(3);
    const rightFrac = clampNumber((Number(body.rightX) || 74) / 100, 0.52, 0.9).toFixed(3);
    const safeSlug = String(body.title || 'clip')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'clip';

    // Download only the requested timestamp window using yt-dlp (no shell interpolation)
    const sectionArg = `*${formatSectionTime(startTime)}-${formatSectionTime(endTime)}`;
    try {
      await runExecFile(
        ytDlpBin,
        [
          '--no-playlist',
          '--no-warnings',
          '--download-sections',
          sectionArg,
          '--force-keyframes-at-cuts',
          '-f',
          'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b',
          '--merge-output-format',
          'mp4',
          '-o',
          `${downloadedBase}.%(ext)s`,
          mediaUrl,
        ],
        120_000
      );
    } catch (dlErr) {
      const msg = dlErr instanceof Error ? dlErr.message : 'yt-dlp download failed.';
      res.status(502).json({
        error: `yt-dlp could not download this clip (${msg}). YouTube may be blocking this server IP — download on your phone and use "Attach Source Video to Export MP4".`,
      });
      return;
    }

    // Check downloaded file exists
    try {
      await fs.access(downloadedMp4);
    } catch {
      res.status(502).json({ error: 'yt-dlp finished without creating an MP4 file.' });
      return;
    }

    // Convert 16:9 downloaded clip into exact 720x1280 (9:16) H.264 + AAC MP4 via FFmpeg
    let filterComplex = '';
    let mapVideo = '';
    if (layoutMode === 'blur') {
      filterComplex =
        '[0:v]split=2[bg][fg];' +
        '[bg]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,boxblur=20:10[bgb];' +
        '[fg]scale=720:-2[fgc];' +
        '[bgb][fgc]overlay=(W-w)/2:(H-h)/2,setsar=1[vout]';
      mapVideo = '[vout]';
    } else if (layoutMode === 'split') {
      filterComplex =
        '[0:v]split=2[t][b];' +
        `[t]crop='min(iw,ih*9/8)':ih:'max(0,min(iw-ow,iw*${leftFrac}-ow/2))':0,scale=720:640,setsar=1[top];` +
        `[b]crop='min(iw,ih*9/8)':ih:'max(0,min(iw-ow,iw*${rightFrac}-ow/2))':0,scale=720:640,setsar=1[bot];` +
        '[top][bot]vstack=inputs=2[vout]';
      mapVideo = '[vout]';
    } else {
      filterComplex =
        `[0:v]crop='min(iw,ih*9/16)':ih:'max(0,min(iw-ow,iw*${focalFrac}-ow/2))':0,scale=720:1280,setsar=1[vout]`;
      mapVideo = '[vout]';
    }

    await runExecFile(
      'ffmpeg',
      [
        '-y',
        '-i',
        downloadedMp4,
        '-t',
        String(duration),
        '-filter_complex',
        filterComplex,
        '-map',
        mapVideo,
        '-map',
        '0:a?',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        outputMp4,
      ],
      180_000
    );

    const mp4Buffer = await fs.readFile(outputMp4);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}_9x16.mp4"`);
    res.setHeader('Content-Length', String(mp4Buffer.length));
    res.end(mp4Buffer);
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  } finally {
    await cleanup();
  }
});

app.post('/api/analyze-link', async (req: Request, res: Response) => {
  try {
    const { url, clipCount, clipLength } = req.body as {
      url?: string;
      clipCount?: number;
      clipLength?: 'short' | 'medium' | 'long';
    };
    const requestedClips = Math.round(clampNumber(Number(clipCount) || 6, 3, 15));
    const safeLength =
      clipLength === 'short' || clipLength === 'long' ? clipLength : 'medium';
    const lengthInstruction =
      safeLength === 'short'
        ? '15 to 28 seconds'
        : safeLength === 'long'
          ? '42 to 60 seconds'
          : '25 to 45 seconds';
    if (!url || typeof url !== 'string' || !isValidHttpUrl(url.trim())) {
      res.status(400).json({ error: 'Please paste a valid http:// or https:// video URL.' });
      return;
    }

    const cleanUrl = url.trim();
    const linkCacheKey = cacheKey(
      'link',
      `${cleanUrl.toLowerCase()}|${requestedClips}|${safeLength}`
    );
    const cachedLink = getCached<Record<string, unknown>>(linkCacheKey);
    if (cachedLink) {
      res.json(cachedLink);
      return;
    }

    const youtubeId = extractYouTubeId(cleanUrl);
    const directVideo = isDirectVideoUrl(cleanUrl);

    let oembedTitle = '';
    let oembedAuthor = '';
    let thumbnailUrl = '';

    if (youtubeId) {
      thumbnailUrl = `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (oembedRes.ok) {
          const data = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          oembedTitle = data.title || '';
          oembedAuthor = data.author_name || '';
          if (data.thumbnail_url) thumbnailUrl = data.thumbnail_url;
        }
      } catch {
        // Proceed cleanly without oEmbed metadata if blocked or unavailable
      }
    }

    // Free metadata fetch (oEmbed already fetched above for YouTube; grab HTML meta tags as fallback)
    const pageMeta =
      !oembedTitle || !directVideo ? await fetchPageMetadata(cleanUrl) : { title: '', description: '', durationSeconds: 0 };
    const resolvedTitle = oembedTitle || pageMeta.title;
    const resolvedDescription = pageMeta.description;
    const defaultDuration = pageMeta.durationSeconds > 15 ? pageMeta.durationSeconds : 240;

    // Step 1: Optional grounded search enrichment (skipped during 60s cooldown after 429)
    let gatheredContext = resolvedDescription ? `Page description: ${resolvedDescription}` : '';
    const sources: Array<{ url: string; title?: string }> = [];
    if (Date.now() > groundingCooldownUntil) {
      try {
        const contextInteraction = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            `Search for public context about this video: its creator/channel, approximate duration in seconds, main topics, spoken language, chapters or highlights, and most engaging moments.`,
            `Video URL: ${cleanUrl}`,
            resolvedTitle ? `Known Title: ${resolvedTitle}` : '',
            oembedAuthor ? `Known Channel: ${oembedAuthor}` : '',
            resolvedDescription ? `Meta Description: ${resolvedDescription}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          tools: [{ type: 'google_search' }],
          store: false,
        });

        if (contextInteraction.output_text) {
          gatheredContext = [gatheredContext, contextInteraction.output_text]
            .filter(Boolean)
            .join('\n\n');
        }
        for (const step of contextInteraction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url) {
                    sources.push({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
      } catch (groundErr) {
        if (isRateLimitOrTransientError(groundErr)) {
          groundingCooldownUntil = Date.now() + 60_000;
        }
        console.info('[ClipPeak] Grounding unavailable; using metadata + single-call analysis.');
      }
    }

    // Step 2: Produce structured peak/hike clip JSON + engagement curve + short punchy caption segments (with fallback models & retry)
    const structureInteraction = await createTextInteractionWithFallback({
      system_instruction: `You are a viral short-form video editor and retention strategist. Given real context about a video, identify EXACTLY ${requestedClips} distinct highest-engagement "hike" / peak moments best suited for 16:9 to 9:16 Reels/Shorts/TikTok clips. Spread them across the timeline without overlapping unnecessarily. Each clip should be ${lengthInstruction} long. Write crisp, natural short caption segments (3–6 words per segment) covering each clip window in the video's primary language. Output strictly matching the JSON schema.`,
      input: [
        `Video URL: ${cleanUrl}`,
        resolvedTitle ? `Video Title: ${resolvedTitle}` : '',
        oembedAuthor ? `Creator/Channel: ${oembedAuthor}` : '',
        pageMeta.durationSeconds > 15 ? `Duration Seconds: ${pageMeta.durationSeconds}` : '',
        `Context gathered:\n${gatheredContext || 'Analyze using URL structure, known title, and creator context.'}`,
        `Generate EXACTLY ${requestedClips} peak clip recommendations, a 48-point engagementCurve (10..100), and short caption transcript segments for each clip (relative timestamps within [startTime, endTime]).`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      thinkingLevel: 'low',
    });

    const parsed = safeJsonParse<Record<string, unknown>>(structureInteraction.output_text, {});
    const analysis = normalizeAnalysis(
      parsed,
      resolvedTitle || 'Linked Video Analysis',
      oembedAuthor || new URL(cleanUrl).hostname.replace(/^www\./, ''),
      defaultDuration,
      requestedClips
    );

    const payload = {
      ...analysis,
      sourceUrl: cleanUrl,
      youtubeId,
      isDirectVideo: directVideo,
      thumbnailUrl: thumbnailUrl || undefined,
      sources: sources.slice(0, 5),
    };
    setCached(linkCacheKey, payload);
    res.json(payload);
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/analyze-video', async (req: Request, res: Response) => {
  try {
    const {
      fileName,
      durationSeconds,
      audioBase64,
      audioMimeType,
      fullTranscript,
      fullSegments,
      frames,
      clipCount,
    } = req.body as {
      fileName?: string;
      durationSeconds?: number;
      audioBase64?: string;
      audioMimeType?: string;
      fullTranscript?: string;
      fullSegments?: TimedSegment[];
      frames?: Array<{ time: number; data: string; mimeType: string }>;
      clipCount?: number;
    };

    const requestedClips = Math.round(clampNumber(Number(clipCount) || 6, 3, 15));
    const duration = Math.max(5, Math.round(Number(durationSeconds) || 60));
    let rawTranscript = typeof fullTranscript === 'string' ? fullTranscript.trim() : '';
    let realSegments: TimedSegment[] = Array.isArray(fullSegments)
      ? fullSegments
          .filter(
            (s) =>
              s &&
              Number.isFinite(Number(s.start)) &&
              Number.isFinite(Number(s.end)) &&
              typeof s.text === 'string' &&
              s.text.trim().length > 0
          )
          .map((s) => ({
            start: clampNumber(Number(s.start), 0, duration),
            end: clampNumber(Number(s.end), Number(s.start) + 0.3, duration),
            text: s.text.trim(),
          }))
      : [];

    // Step 1: Real timestamped audio transcription if caller did not already send chunk-stitched segments
    if (
      realSegments.length === 0 &&
      audioBase64 &&
      typeof audioBase64 === 'string' &&
      audioBase64.length > 100
    ) {
      const transcribed = await transcribeAudioWithTimestamps(
        audioBase64,
        audioMimeType || 'audio/wav',
        0,
        duration
      );
      rawTranscript = transcribed.text || rawTranscript;
      realSegments = transcribed.segments;
    }

    // Format compact timestamped transcript so AI picks exact real speech windows
    const formattedTimedTranscript =
      realSegments.length > 0
        ? realSegments
            .slice(0, 600)
            .map((s) => `[${s.start.toFixed(1)}s-${s.end.toFixed(1)}s] ${s.text}`)
            .join('\n')
        : rawTranscript.slice(0, 18000);

    // Step 2: Multimodal analysis of frames + timestamped transcript to find peak moments and 9:16 focal point
    const inputBlocks: Array<Record<string, unknown>> = [];
    if (Array.isArray(frames)) {
      for (const frame of frames.slice(0, 8)) {
        if (frame?.data && frame?.mimeType) {
          inputBlocks.push({
            type: 'image',
            mime_type: frame.mimeType,
            data: frame.data,
          });
        }
      }
    }

    const analysisPrompt = [
      `Analyze this uploaded video file (${fileName || 'uploaded-video.mp4'}), total duration: ${duration} seconds.`,
      formattedTimedTranscript
        ? `Real VERBATIM timestamped speech:\n"""\n${formattedTimedTranscript.slice(0, 18000)}\n"""`
        : 'No clear speech audio track was detected; analyze the visual frames to generate engaging peak moments and descriptive visual caption segments.',
      `Identify EXACTLY ${requestedClips} distinct highest-energy peak "hike" clips within 0..${duration} seconds. Spread them cleanly across the full video timeline (if the video is very short under 30s, create shorter punchy sub-clips of 8–18s each).`,
      `Determine the horizontal focalX (15..85) where the main speaker/subject stands in the 16:9 frame so our 9:16 auto-crop keeps them centered.`,
      `For each clip's transcript array, copy the EXACT spoken words and exact timestamps from the real transcript above — do NOT paraphrase, invent, or translate words.`,
      `Keep all timestamps strictly within [0, ${duration}].`,
    ].join('\n\n');

    inputBlocks.push({ type: 'text', text: analysisPrompt });

    const structureInteraction = await createTextInteractionWithFallback({
      system_instruction:
        'You are an expert short-form video editor and localization producer. Identify peak viral moments, exact 9:16 framing center (focalX), spoken source language, 48-point engagementCurve, and VERBATIM caption segments matching the exact spoken words and timestamps provided. Always return valid JSON strictly matching the schema.',
      input: inputBlocks,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      thinkingLevel: 'low',
    });

    const parsed = safeJsonParse<Record<string, unknown>>(structureInteraction.output_text, {});
    const cleanName = (fileName || 'Uploaded Video').replace(/\.[^.]+$/, '');
    const analysis = normalizeAnalysis(
      parsed,
      cleanName,
      'Uploaded Media',
      duration,
      requestedClips
    );

    // Guarantee captions match the EXACT real spoken words & timestamps from gemini-3.5-transcribe
    if (realSegments.length > 0) {
      analysis.clips = analysis.clips.map((clip) => {
        const overlapping = realSegments.filter(
          (s) => s.end > clip.startTime + 0.1 && s.start < clip.endTime - 0.1
        );
        if (overlapping.length >= 1) {
          return {
            ...clip,
            transcript: overlapping.map((s) => ({
              start: clampNumber(s.start, clip.startTime, clip.endTime),
              end: clampNumber(s.end, clip.startTime + 0.2, clip.endTime),
              text: s.text,
            })),
          };
        }
        return clip;
      });
    }

    res.json({
      ...analysis,
      rawTranscript,
      exactTranscript: realSegments.length > 0,
    });
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/dub-video', async (req: Request, res: Response) => {
  try {
    const {
      segments,
      targetLanguageName,
      targetLanguageCode,
      voice,
      secondaryVoice,
      multiSpeaker,
      style,
    } = req.body as {
      segments?: Array<{ start: number; end: number; text: string }>;
      targetLanguageName?: string;
      targetLanguageCode?: string;
      voice?: string;
      secondaryVoice?: string;
      multiSpeaker?: boolean;
      style?: string;
    };

    if (!Array.isArray(segments) || segments.length === 0) {
      res.status(400).json({ error: 'No transcript segments available to dub.' });
      return;
    }
    if (!targetLanguageName || !targetLanguageCode) {
      res.status(400).json({ error: 'Please select a target language for dubbing.' });
      return;
    }

    const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
    const selectedVoice = allowedVoices.includes(voice || '') ? (voice as string) : 'Kore';
    const selectedSecondVoice = allowedVoices.includes(secondaryVoice || '')
      ? (secondaryVoice as string)
      : selectedVoice === 'Puck'
        ? 'Kore'
        : 'Puck';

    // Step 1: Translate each timed segment cleanly into target language (with retry + fallback models)
    const translationInteraction = await createTextInteractionWithFallback({
      system_instruction: `You are a professional film dubbing and subtitle translator. Translate every segment naturally into ${targetLanguageName} (${targetLanguageCode}) preserving tone, energy, and spoken rhythm so the dubbed voice fits the original timing. Return strictly matching JSON.`,
      input: JSON.stringify({
        targetLanguage: targetLanguageName,
        segments: segments.map((s) => ({
          start: s.start,
          end: s.end,
          text: s.text,
        })),
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translatedFullText: { type: 'string' },
            translatedSegments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  start: { type: 'number' },
                  end: { type: 'number' },
                  text: { type: 'string' },
                },
                required: ['start', 'end', 'text'],
              },
            },
          },
          required: ['translatedFullText', 'translatedSegments'],
        },
      },
      thinkingLevel: 'low',
    });

    const parsedTranslation = safeJsonParse<{
      translatedFullText?: string;
      translatedSegments?: Array<{ start: number; end: number; text: string }>;
    }>(translationInteraction.output_text, {});

    const translatedSegments =
      Array.isArray(parsedTranslation.translatedSegments) &&
      parsedTranslation.translatedSegments.length > 0
        ? parsedTranslation.translatedSegments.map((s, idx) => ({
            start: Number.isFinite(Number(s.start)) ? Number(s.start) : segments[idx]?.start ?? idx * 3,
            end: Number.isFinite(Number(s.end)) ? Number(s.end) : segments[idx]?.end ?? idx * 3 + 3,
            text: String(s.text || segments[idx]?.text || '').trim(),
          }))
        : segments;

    const translatedFullText =
      parsedTranslation.translatedFullText?.trim() ||
      translatedSegments.map((s) => s.text).join(' ');

    // Step 2: Synthesize AI dubbed speech (Single speaker OR Dual-speaker podcast mode)
    let ttsInteraction;
    if (multiSpeaker && translatedSegments.length >= 2) {
      const dualInputs = translatedSegments.map((seg, idx) => {
        const speakerName = idx % 2 === 0 ? 'Host' : 'Guest';
        return {
          type: 'text' as const,
          text: `${speakerName}: ${seg.text}`,
          annotations: [
            {
              type: 'speech_metadata' as const,
              speaker: speakerName,
              style:
                idx % 2 === 0
                  ? style || `Energetic, engaging ${targetLanguageName} host`
                  : `Natural, responsive ${targetLanguageName} co-host`,
            },
          ],
        };
      });

      try {
        ttsInteraction = await withRetry(
          () =>
            audioAi.interactions.create({
              model: 'gemini-3.8-flash-tts',
              input: dualInputs,
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: {
                  speakers: [
                    { speaker: 'Host', voice: selectedVoice },
                    { speaker: 'Guest', voice: selectedSecondVoice },
                  ],
                },
              },
              store: false,
            }),
          2
        );
      } catch {
        // Fallback to single-speaker flash-lite TTS if dual-speaker hits rate-limit or rejects script
        ttsInteraction = await withRetry(
          () =>
            audioAi.interactions.create({
              model: 'gemini-3.8-flash-lite-tts',
              input: translatedFullText.slice(0, 2800),
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [{ voice: selectedVoice }],
              },
              store: false,
            }),
          2
        );
      }
    } else {
      try {
        ttsInteraction = await withRetry(
          () =>
            audioAi.interactions.create({
              model: 'gemini-3.8-flash-lite-tts',
              input: [
                {
                  type: 'text',
                  text: translatedFullText.slice(0, 2800),
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style: style || `Natural, expressive ${targetLanguageName} video voiceover narrator`,
                    },
                  ],
                },
              ],
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [{ voice: selectedVoice }],
              },
              store: false,
            }),
          2
        );
      } catch {
        ttsInteraction = await withRetry(
          () =>
            audioAi.interactions.create({
              model: 'gemini-3.8-flash-lite-tts',
              input: translatedFullText.slice(0, 2800),
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [{ voice: selectedVoice }],
              },
              store: false,
            }),
          2
        );
      }
    }

    const audio = ttsInteraction.output_audio;
    if (!audio?.data) {
      res.status(502).json({
        error: `Translation succeeded, but voice synthesis returned no audio for ${targetLanguageName}.`,
      });
      return;
    }

    res.json({
      targetLanguageName,
      targetLanguageCode,
      voice: selectedVoice,
      secondaryVoice: multiSpeaker ? selectedSecondVoice : undefined,
      multiSpeaker: Boolean(multiSpeaker),
      translatedFullText,
      translatedSegments,
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/translate-captions', async (req: Request, res: Response) => {
  try {
    const { segments, targetLanguageName, targetLanguageCode } = req.body as {
      segments?: Array<{ start: number; end: number; text: string }>;
      targetLanguageName?: string;
      targetLanguageCode?: string;
    };

    if (!Array.isArray(segments) || segments.length === 0 || !targetLanguageName) {
      res.status(400).json({ error: 'Segments and target language are required.' });
      return;
    }

    const trKey = cacheKey(
      'tr',
      `${targetLanguageCode || targetLanguageName}|${JSON.stringify(segments).slice(0, 1500)}`
    );
    const cachedTr = getCached<Record<string, unknown>>(trKey);
    if (cachedTr) {
      res.json(cachedTr);
      return;
    }

    const interaction = await createTextInteractionWithFallback({
      system_instruction: `Translate these short video caption lines accurately into ${targetLanguageName} (${targetLanguageCode || targetLanguageName}). Keep each caption concise (3–7 words) so it fits cleanly inside a 9:16 vertical video frame. Return strictly matching JSON.`,
      input: JSON.stringify(segments),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translatedSegments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  start: { type: 'number' },
                  end: { type: 'number' },
                  text: { type: 'string' },
                },
                required: ['start', 'end', 'text'],
              },
            },
          },
          required: ['translatedSegments'],
        },
      },
      thinkingLevel: 'minimal',
    });

    const parsed = safeJsonParse<{
      translatedSegments?: Array<{ start: number; end: number; text: string }>;
    }>(interaction.output_text, {});

    const payload = {
      translatedSegments: parsed.translatedSegments || segments,
      targetLanguageName,
      targetLanguageCode,
    };
    setCached(trKey, payload);
    res.json(payload);
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/analyze-live', async (req: Request, res: Response) => {
  try {
    const { url, clipCount } = req.body as { url?: string; clipCount?: number };
    const requestedClips = Math.round(clampNumber(Number(clipCount) || 6, 3, 15));
    if (!url || typeof url !== 'string' || !isValidHttpUrl(url.trim())) {
      res.status(400).json({ error: 'Please paste a valid YouTube Live, Twitch, Kick, or .m3u8 stream link.' });
      return;
    }

    const cleanUrl = url.trim();
    const liveCacheKey = cacheKey('live', `${cleanUrl.toLowerCase()}|${requestedClips}`);
    const cachedLive = getCached<Record<string, unknown>>(liveCacheKey);
    if (cachedLive) {
      res.json(cachedLive);
      return;
    }

    const detected = detectLivePlatform(cleanUrl);
    let oembedTitle = '';
    let oembedAuthor = '';
    let thumbnailUrl = '';

    if (detected.platform === 'youtube' && detected.embedId) {
      thumbnailUrl = `https://i.ytimg.com/vi/${detected.embedId}/hqdefault.jpg`;
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (oembedRes.ok) {
          const data = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          oembedTitle = data.title || '';
          oembedAuthor = data.author_name || '';
          if (data.thumbnail_url) thumbnailUrl = data.thumbnail_url;
        }
      } catch {
        // Proceed without oEmbed metadata if blocked
      }
    }

    const liveMeta = !oembedTitle ? await fetchPageMetadata(cleanUrl) : { title: '', description: '', durationSeconds: 0 };
    const resolvedLiveTitle = oembedTitle || liveMeta.title;

    // Optional grounded search enrichment (skipped during 60s cooldown after 429)
    let gathered = liveMeta.description ? `Stream description: ${liveMeta.description}` : '';
    if (Date.now() > groundingCooldownUntil) {
      try {
        const contextInteraction = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            `Search for public context about this LIVE stream (${detected.platform}): streamer/channel, current live topic or game/event, audience vibe, and best vertical 9:16 highlight angles or caption overlays.`,
            `Live URL: ${cleanUrl}`,
            detected.channelName ? `Channel: ${detected.channelName}` : '',
            resolvedLiveTitle ? `Known Title: ${resolvedLiveTitle}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          tools: [{ type: 'google_search' }],
          store: false,
        });
        if (contextInteraction.output_text) {
          gathered = [gathered, contextInteraction.output_text].filter(Boolean).join('\n\n');
        }
      } catch (groundErr) {
        if (isRateLimitOrTransientError(groundErr)) {
          groundingCooldownUntil = Date.now() + 60_000;
        }
        console.info('[ClipPeak] Live stream grounding unavailable; using metadata + single-call analysis.');
      }
    }

    const structureInteraction = await createTextInteractionWithFallback({
      system_instruction: `You are a live-stream producer converting horizontal 16:9 live broadcasts (YouTube Live, Twitch, Kick, HLS) into engaging 9:16 vertical Shorts/Reels feeds. Output crisp JSON with EXACTLY ${requestedClips} distinct vertical highlight clip presets (with short punchy live caption lines, hook banners, chat reaction hooks), a 48-point energy curve, and recommended 9:16 framing center (focalX).`,
      input: [
        `Platform: ${detected.platform}`,
        `URL: ${cleanUrl}`,
        resolvedLiveTitle ? `Title: ${resolvedLiveTitle}` : '',
        oembedAuthor || detected.channelName ? `Channel: ${oembedAuthor || detected.channelName}` : '',
        `Context:\n${gathered || 'Live broadcast stream ready for vertical 9:16 conversion.'}`,
        `Generate EXACTLY ${requestedClips} distinct live highlight/overlay clips across a 300-second showcase window.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      thinkingLevel: 'low',
    });

    const parsed = safeJsonParse<Record<string, unknown>>(structureInteraction.output_text, {});
    const fallbackTitle =
      resolvedLiveTitle ||
      (detected.channelName ? `${detected.channelName} Live` : 'Live Stream 9:16 Feed');
    const fallbackChannel =
      oembedAuthor || detected.channelName || detected.platform.toUpperCase();
    const analysis = normalizeAnalysis(
      parsed,
      fallbackTitle,
      fallbackChannel,
      300,
      requestedClips
    );

    const payload = {
      ...analysis,
      sourceUrl: cleanUrl,
      youtubeId: detected.platform === 'youtube' ? detected.embedId : null,
      isDirectVideo: detected.platform === 'direct',
      isHlsStream: detected.platform === 'hls',
      thumbnailUrl: thumbnailUrl || undefined,
      liveInfo: {
        platform: detected.platform,
        channelName: oembedAuthor || detected.channelName,
        embedId: detected.embedId,
        hlsUrl: detected.platform === 'hls' ? cleanUrl : undefined,
        isLive: true,
      },
    };
    setCached(liveCacheKey, payload);
    res.json(payload);
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/social-kit', async (req: Request, res: Response) => {
  try {
    const { title, hookLine, transcriptText, languageName } = req.body as {
      title?: string;
      hookLine?: string;
      transcriptText?: string;
      languageName?: string;
    };

    const lang = languageName || 'English';
    const skKey = cacheKey(
      'sk',
      `${lang}|${title || ''}|${hookLine || ''}|${(transcriptText || '').slice(0, 600)}`
    );
    const cachedSk = getCached<Record<string, unknown>>(skKey);
    if (cachedSk) {
      res.json(cachedSk);
      return;
    }

    const interaction = await createTextInteractionWithFallback({
      system_instruction: `You are a viral short-form growth strategist for YouTube Shorts, Instagram Reels, and TikTok. Generate high-CTR titles, a punchy description, 8 relevant hashtags (no clutter), 3 scroll-stopping top hook banners (under 6 words each), and a short best-time-to-post tip in ${lang}. Return strictly valid JSON.`,
      input: JSON.stringify({
        clipTitle: title || 'Peak Highlight Clip',
        hookLine: hookLine || '',
        transcript: (transcriptText || '').slice(0, 1200),
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            titles: { type: 'array', items: { type: 'string' } },
            description: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
            hookIdeas: { type: 'array', items: { type: 'string' } },
            bestTimeToPost: { type: 'string' },
          },
          required: ['titles', 'description', 'hashtags', 'hookIdeas', 'bestTimeToPost'],
        },
      },
      thinkingLevel: 'minimal',
    });

    const parsed = safeJsonParse<{
      titles?: string[];
      description?: string;
      hashtags?: string[];
      hookIdeas?: string[];
      bestTimeToPost?: string;
    }>(interaction.output_text, {});

    const payload = {
      titles: Array.isArray(parsed.titles) ? parsed.titles.slice(0, 4) : [],
      description: parsed.description || '',
      hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 10) : [],
      hookIdeas: Array.isArray(parsed.hookIdeas) ? parsed.hookIdeas.slice(0, 4) : [],
      bestTimeToPost: parsed.bestTimeToPost || '7 PM – 10 PM local time',
    };
    setCached(skKey, payload);
    res.json(payload);
  } catch (err) {
    const { status, message } = formatError(err);
    res.status(status).json({ error: message });
  }
});

registerAutoClipperRoutes(app, {
  ai,
  isSafeExternalUrl,
  transcribeAudioWithTimestamps,
  formatError,
});

// Return JSON 404 for unknown /api routes instead of falling through to SPA HTML
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Always return JSON for Express/body-parser errors (413 Payload Too Large, malformed JSON, etc.)
app.use(
  (
    err: { status?: number; statusCode?: number; type?: string; message?: string },
    req: Request,
    res: Response,
    next: express.NextFunction
  ) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api')) {
      if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
        res.status(413).json({
          error:
            'Uploaded file ya request payload bahut bada hai. Kripya 30 MB se chhota video ya clip try karein.',
        });
        return;
      }
      if (err?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const status =
        typeof err?.status === 'number' && err.status >= 400 && err.status < 600
          ? err.status
          : 500;
      res.status(status).json({ error: err?.message || 'Unexpected server error.' });
      return;
    }
    next(err);
  }
);

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClipPeak Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
