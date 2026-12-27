import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  FileText,
  Link2,
  Loader2,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
} from 'lucide-react';

type LayoutMode = 'auto' | 'crop' | 'blur' | 'split';
type ExportQuality = 'high' | 'balanced' | 'compact';
type ResolvedSourceKind = 'upload' | 'direct' | 'cloud' | 'cobalt';

type JobStatus =
  | 'queued'
  | 'downloading'
  | 'probing'
  | 'extracting_audio'
  | 'transcribing'
  | 'analyzing'
  | 'rendering'
  | 'completed'
  | 'failed';

interface AutoClipItem {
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
  speakerCount: 1 | 2;
  trackingLabel: string;
  subtitlesBurned: boolean;
  segmentCount: number;
  exportQuality?: ExportQuality;
  fileSizeBytes: number;
  videoUrl: string;
  thumbUrl?: string;
  downloadUrl: string;
  srtUrl: string;
  previewText: string;
}

interface AutoClipJob {
  jobId: string;
  status: JobStatus;
  progress: number;
  stageLabel: string;
  message: string;
  sourceName: string;
  sourceType: 'upload' | 'url';
  resolvedSourceKind?: ResolvedSourceKind;
  sourceDuration: number;
  sourceWidth: number;
  sourceHeight: number;
  analyzedDuration: number;
  requestedClips: number;
  layoutMode: LayoutMode;
  exportQuality?: ExportQuality;
  burnSubtitles: boolean;
  transcriptSnippet: string;
  clips: AutoClipItem[];
  error: string | null;
}

interface HealthInfo {
  ffmpegAvailable: boolean;
  cobaltConfigured?: boolean;
  maxUploadMb: number;
  chunkSizeBytes?: number;
  maxAnalyzedMinutes: number;
  outputResolution: string;
  defaultExportQuality?: ExportQuality;
}

const ACTIVE_JOB_STORAGE_KEY = 'clippeak_autoclip_last_job';
const DEFAULT_MAX_UPLOAD_MB = 1024; // 1 GB
const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB mobile-safe slices

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function formatUploadLimit(maxUploadMb: number): string {
  if (maxUploadMb >= 1024 && maxUploadMb % 1024 === 0) {
    return `${maxUploadMb / 1024} GB`;
  }
  return `${maxUploadMb} MB`;
}

function isRestrictedWatchUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    return (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'instagram.com' ||
      host === 'tiktok.com' ||
      host === 'facebook.com' ||
      host === 'fb.watch' ||
      host === 'x.com' ||
      host === 'twitter.com'
    );
  } catch {
    return false;
  }
}

const QUALITY_OPTIONS: Array<{ id: ExportQuality; label: string; hint: string }> = [
  { id: 'high', label: 'High', hint: 'CRF 18 · 192k' },
  { id: 'balanced', label: 'Balanced', hint: 'CRF 20 · 160k' },
  { id: 'compact', label: 'Compact', hint: 'CRF 24 · 128k' },
];

function formatQualityLabel(q?: ExportQuality): string {
  if (q === 'compact') return 'Compact (CRF 24)';
  if (q === 'balanced') return 'Balanced (CRF 20)';
  return 'High (CRF 18)';
}

function getLinkHint(
  raw: string,
  cobaltConfigured: boolean
): { tone: 'neutral' | 'ok' | 'info' | 'warn'; text: string; blocked: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (isRestrictedWatchUrl(trimmed)) {
      if (cobaltConfigured) {
        return {
          tone: 'info',
          text: 'Will resolve original stream via your configured Cobalt server.',
          blocked: false,
        };
      }
      return {
        tone: 'warn',
        text: 'Platform watch pages cannot be scraped without a configured COBALT_API_URL server secret. Paste a direct MP4/Dropbox/Google Drive link or upload the exported file (lossless chunk upload).',
        blocked: true,
      };
    }
    if (host === 'dropbox.com' || host === 'dl.dropboxusercontent.com') {
      return {
        tone: 'ok',
        text: 'Dropbox share link detected — will fetch the original video file directly.',
        blocked: false,
      };
    }
    if (host === 'drive.google.com') {
      return {
        tone: 'ok',
        text: 'Google Drive link detected — make sure file sharing is set to "Anyone with the link".',
        blocked: false,
      };
    }
    if (/\.(mp4|mov|webm|mkv|m4v)(\?|$)/i.test(parsed.pathname + parsed.search)) {
      return {
        tone: 'ok',
        text: 'Direct video URL detected — streaming original bytes to FFmpeg.',
        blocked: false,
      };
    }
    return {
      tone: 'neutral',
      text: 'Ensure this URL points directly to an authorized video file (.mp4, .mov, .webm, .mkv).',
      blocked: false,
    };
  } catch {
    return {
      tone: 'neutral',
      text: 'Enter a valid https:// video link.',
      blocked: false,
    };
  }
}

const PIPELINE_STEPS: Array<{ key: string; label: string; statuses: JobStatus[] }> = [
  { key: 'probe', label: 'Inspect', statuses: ['queued', 'downloading', 'probing'] },
  { key: 'audio', label: 'Audio', statuses: ['extracting_audio'] },
  { key: 'transcribe', label: 'Transcribe', statuses: ['transcribing'] },
  { key: 'analyze', label: 'Moments', statuses: ['analyzing'] },
  { key: 'render', label: 'Render 9:16', statuses: ['rendering', 'completed'] },
];

function getStepIndex(status: JobStatus): number {
  if (status === 'completed') return 5;
  if (status === 'rendering') return 4;
  if (status === 'analyzing') return 3;
  if (status === 'transcribing') return 2;
  if (status === 'extracting_audio') return 1;
  return 0;
}

export const AutoClipperModule: React.FC = () => {
  const [sourceMode, setSourceMode] = useState<'upload' | 'url'>('url');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [clipCount, setClipCount] = useState(6);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('auto');
  const [exportQuality, setExportQuality] = useState<ExportQuality>('high');
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [dragActive, setDragActive] = useState(false);

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [uploadDetail, setUploadDetail] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [job, setJob] = useState<AutoClipJob | null>(null);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopRealtimeUpdates = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchJobSnapshot = useCallback(async (jobId: string): Promise<AutoClipJob | null> => {
    try {
      const resp = await fetch(`/api/auto-clip/jobs/${encodeURIComponent(jobId)}`);
      if (!resp.ok) {
        if (resp.status === 404) {
          try {
            window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
        return null;
      }
      const data = (await resp.json()) as AutoClipJob;
      setJob(data);
      if (data.status === 'completed' || data.status === 'failed') {
        stopRealtimeUpdates();
      }
      return data;
    } catch {
      return null;
    }
  }, [stopRealtimeUpdates]);

  const subscribeToJob = useCallback(
    (jobId: string) => {
      stopRealtimeUpdates();
      try {
        window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, jobId);
      } catch {
        // ignore
      }

      if (typeof EventSource !== 'undefined') {
        const es = new EventSource(`/api/auto-clip/jobs/${encodeURIComponent(jobId)}/stream`);
        eventSourceRef.current = es;

        es.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data) as AutoClipJob;
            setJob(payload);
            if (payload.status === 'completed' || payload.status === 'failed') {
              stopRealtimeUpdates();
            }
          } catch {
            // ignore malformed event chunk
          }
        };

        es.onerror = () => {
          es.close();
          if (eventSourceRef.current === es) {
            eventSourceRef.current = null;
          }
        };
      }

      // Always run a gentle polling fallback alongside SSE so buffering mobile proxies never stall UI progress
      pollTimerRef.current = window.setInterval(() => {
        void fetchJobSnapshot(jobId);
      }, 2500);
    },
    [fetchJobSnapshot, stopRealtimeUpdates]
  );

  // Check backend FFmpeg readiness & restore active session job on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const resp = await fetch('/api/auto-clip/health');
        if (resp.ok && active) {
          setHealth((await resp.json()) as HealthInfo);
        }
      } catch {
        // ignore initial check error
      }
      if (!active) return;
      try {
        const savedId = window.sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
        if (savedId) {
          const snap = await fetchJobSnapshot(savedId);
          if (snap && snap.status !== 'completed' && snap.status !== 'failed') {
            subscribeToJob(savedId);
          }
        }
      } catch {
        // ignore storage errors
      }
    })();

    return () => {
      active = false;
      stopRealtimeUpdates();
    };
  }, [fetchJobSnapshot, stopRealtimeUpdates, subscribeToJob]);

  const handleFilePicked = (file: File | null) => {
    setUiError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const limitMb = health?.maxUploadMb ?? DEFAULT_MAX_UPLOAD_MB;
    const maxBytes = limitMb * 1024 * 1024;
    if (file.size > maxBytes) {
      setUiError(
        `File is too large (${formatFileSize(file.size)}). Maximum allowed size is ${formatUploadLimit(limitMb)}.`
      );
      return;
    }
    setSelectedFile(file);
  };

  const uploadSingleChunk = (
    uploadId: string,
    offset: number,
    blob: Blob,
    totalSize: number
  ): Promise<number> => {
    return new Promise((resolve, reject) => {
      const qs = new URLSearchParams({
        uploadId,
        offset: String(offset),
      });
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/auto-clip/upload/chunk?${qs.toString()}`, true);
      xhr.timeout = 60_000;
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const uploadedNow = Math.min(totalSize, offset + ev.loaded);
          const pct = Math.min(99, Math.round((uploadedNow / totalSize) * 100));
          setUploadPercent(pct);
          setUploadDetail(`${formatFileSize(uploadedNow)} / ${formatFileSize(totalSize)}`);
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}') as {
            receivedBytes?: number;
            expectedOffset?: number;
            error?: string;
          };
          if (xhr.status >= 200 && xhr.status < 300 && typeof data.receivedBytes === 'number') {
            resolve(data.receivedBytes);
          } else {
            const err = new Error(data.error || `Chunk upload failed (HTTP ${xhr.status}).`) as Error & {
              expectedOffset?: number;
              status?: number;
            };
            err.expectedOffset = data.expectedOffset;
            err.status = xhr.status;
            reject(err);
          }
        } catch {
          reject(new Error('Unexpected server response during chunk upload.'));
        }
      };

      xhr.onerror = () => reject(new Error('Network interrupted while uploading chunk.'));
      xhr.ontimeout = () => reject(new Error('Chunk upload timed out on slow connection.'));
      xhr.send(blob);
    });
  };

  const startUploadJob = async () => {
    if (!selectedFile) {
      setUiError('Please select a video file first.');
      return;
    }
    setUiError(null);
    setSubmitting(true);
    setUploadPercent(0);
    setUploadDetail(`0 KB / ${formatFileSize(selectedFile.size)}`);

    try {
      const initResp = await fetch('/api/auto-clip/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: selectedFile.name || 'video.mp4',
          totalSize: selectedFile.size,
          clipCount,
          layoutMode,
          exportQuality,
          burnSubtitles,
        }),
      });
      const initData = (await initResp.json().catch(() => ({}))) as {
        uploadId?: string;
        chunkSizeBytes?: number;
        error?: string;
      };
      if (!initResp.ok || !initData.uploadId) {
        throw new Error(initData.error || `Could not start upload (HTTP ${initResp.status}).`);
      }

      const uploadId = initData.uploadId;
      const chunkSize = Math.max(
        1024 * 1024,
        Math.min(DEFAULT_CHUNK_BYTES, initData.chunkSizeBytes || health?.chunkSizeBytes || DEFAULT_CHUNK_BYTES)
      );
      const totalSize = selectedFile.size;
      let offset = 0;

      while (offset < totalSize) {
        const end = Math.min(totalSize, offset + chunkSize);
        const slice = selectedFile.slice(offset, end);

        let lastErr: unknown = null;
        let nextOffset = offset;
        let chunkSucceeded = false;

        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            nextOffset = await uploadSingleChunk(uploadId, offset, slice, totalSize);
            chunkSucceeded = true;
            break;
          } catch (err) {
            lastErr = err;
            const typed = err as { expectedOffset?: number; status?: number };
            if (typed.status === 409 && typeof typed.expectedOffset === 'number') {
              nextOffset = typed.expectedOffset;
              chunkSucceeded = true;
              break;
            }
            if (typed.status === 404 || typed.status === 413 || typed.status === 400) {
              throw err;
            }
            if (attempt < 3) {
              await new Promise((r) => window.setTimeout(r, 1200 * attempt));
            }
          }
        }

        if (!chunkSucceeded) {
          throw lastErr instanceof Error
            ? lastErr
            : new Error('Upload failed after retrying. Please check your connection and try again.');
        }

        offset = nextOffset;
        setUploadPercent(Math.min(99, Math.round((offset / totalSize) * 100)));
        setUploadDetail(`${formatFileSize(offset)} / ${formatFileSize(totalSize)}`);
      }

      const completeResp = await fetch('/api/auto-clip/upload/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId }),
      });
      const data = (await completeResp.json().catch(() => ({}))) as AutoClipJob & { error?: string };
      if (!completeResp.ok || !data.jobId) {
        throw new Error(data.error || `Failed to finalize upload (HTTP ${completeResp.status}).`);
      }

      setUploadPercent(100);
      setJob(data);
      subscribeToJob(data.jobId);
    } catch (err) {
      setUiError(
        err instanceof Error
          ? err.message
          : 'Network error while uploading video. Please check your connection and retry.'
      );
    } finally {
      setSubmitting(false);
      setUploadPercent(null);
      setUploadDetail('');
    }
  };

  const startUrlJob = async () => {
    const trimmed = videoUrl.trim();
    if (!trimmed) {
      setUiError('Please paste an authorized direct video URL (.mp4, .mov, .webm, .mkv).');
      return;
    }
    setUiError(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/auto-clip/from-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          clipCount,
          layoutMode,
          exportQuality,
          burnSubtitles,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as AutoClipJob & { error?: string };
      if (!resp.ok || !data.jobId) {
        setUiError(data.error || `Could not start clipping job (HTTP ${resp.status}).`);
        return;
      }
      setJob(data);
      subscribeToJob(data.jobId);
    } catch {
      setUiError('Network error while contacting backend. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isProcessing) return;
    if (sourceMode === 'upload') {
      void startUploadJob();
    } else {
      void startUrlJob();
    }
  };

  const handleDeleteJob = async () => {
    if (!job || deleting) return;
    setDeleting(true);
    stopRealtimeUpdates();
    try {
      await fetch(`/api/auto-clip/jobs/${encodeURIComponent(job.jobId)}`, {
        method: 'DELETE',
      });
    } catch {
      // ignore cleanup error
    } finally {
      try {
        window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      } catch {
        // ignore
      }
      setJob(null);
      setUiError(null);
      setDeleting(false);
    }
  };

  const isProcessing =
    Boolean(job) &&
    job!.status !== 'completed' &&
    job!.status !== 'failed';

  const linkHint =
    sourceMode === 'url' ? getLinkHint(videoUrl, Boolean(health?.cobaltConfigured)) : null;
  const linkBlocked = Boolean(linkHint?.blocked);
  const currentStepIdx = job ? getStepIndex(job.status) : -1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5733]/30 bg-[#FF5733]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FF8A70]">
            <Sparkles className="h-3 w-3" />
            Server-side FFmpeg · 1080×1920 H.264
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Automatic Video Clipper
          </h1>
          <p className="max-w-2xl text-sm text-zinc-400">
            Upload a video or paste an authorized direct link to automatically detect 5–10 viral moments, track subjects into 9:16 vertical format, burn synchronized subtitles, and download ready-to-post MP4 clips.
          </p>
        </div>

        {health && !health.ffmpegAvailable && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            FFmpeg unavailable on server
          </div>
        )}
      </section>

      {/* Main Input Form */}
      <form
        onSubmit={handleStart}
        className="rounded-2xl border border-white/10 bg-[#111114] p-4 shadow-xl sm:p-6"
      >
        {/* Source Mode Switcher */}
        <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-900/90 p-1 sm:inline-grid sm:w-auto">
          <button
            type="button"
            disabled={isProcessing || submitting}
            onClick={() => {
              setSourceMode('upload');
              setUiError(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              sourceMode === 'upload'
                ? 'bg-[#FF5733] text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Upload className="h-4 w-4" />
            Upload Video
          </button>
          <button
            type="button"
            disabled={isProcessing || submitting}
            onClick={() => {
              setSourceMode('url');
              setUiError(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              sourceMode === 'url'
                ? 'bg-[#FF5733] text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Link2 className="h-4 w-4" />
            Authorized URL
          </button>
        </div>

        {/* Upload Dropzone OR Direct URL Input */}
        {sourceMode === 'upload' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0] || null;
              handleFilePicked(f);
            }}
            onClick={() => {
              if (!isProcessing && !submitting) {
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-xl border border-dashed p-6 text-center transition-colors sm:p-8 ${
              dragActive
                ? 'border-[#FF5733] bg-[#FF5733]/10'
                : selectedFile
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-white/15 bg-zinc-950/60 hover:border-white/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv,.m4v"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
            />
            {selectedFile ? (
              <div className="space-y-1.5">
                <Film className="mx-auto h-8 w-8 text-emerald-400" />
                <p className="break-all text-sm font-medium text-white">{selectedFile.name}</p>
                <p className="text-xs text-zinc-400">
                  {formatFileSize(selectedFile.size)} · Tap to change video
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <Upload className="mx-auto h-8 w-8 text-zinc-400" />
                <p className="text-sm font-medium text-white">
                  Tap to choose a video or drop it here
                </p>
                <p className="text-xs text-zinc-500">
                  MP4, MOV, WebM, MKV · Up to {formatUploadLimit(health?.maxUploadMb ?? DEFAULT_MAX_UPLOAD_MB)} · First{' '}
                  {health?.maxAnalyzedMinutes ?? 10} min analyzed per run
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <label htmlFor="autoclip-url" className="block text-xs font-medium text-zinc-300">
              Authorized video URL (Direct MP4/MOV/WebM/MKV, Dropbox, or public Google Drive)
            </label>
            <input
              id="autoclip-url"
              type="url"
              value={videoUrl}
              disabled={isProcessing || submitting}
              onChange={(e) => {
                setVideoUrl(e.target.value);
                setUiError(null);
              }}
              placeholder="https://example.com/original-video.mp4"
              className="w-full rounded-xl border border-white/12 bg-zinc-950 px-4 py-3 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#FF5733]"
            />
            {linkHint ? (
              <div
                className={`flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed ${
                  linkHint.tone === 'warn'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    : linkHint.tone === 'ok'
                      ? 'border-emerald-500/25 bg-emerald-500/8 text-emerald-200'
                      : linkHint.tone === 'info'
                        ? 'border-sky-500/30 bg-sky-500/10 text-sky-200'
                        : 'border-white/10 bg-zinc-950/60 text-zinc-400'
                }`}
              >
                {linkHint.tone === 'warn' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
                )}
                <span>{linkHint.text}</span>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                {health?.cobaltConfigured
                  ? 'Cobalt bridge is active — paste an authorized link to stream original quality straight to FFmpeg.'
                  : 'Paste a direct MP4/MOV/WebM/MKV, Dropbox, or public Google Drive link. File uploads are byte-for-byte lossless.'}
              </p>
            )}
          </div>
        )}

        {/* Controls Grid */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {/* Clip count */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">Number of Clips</span>
              <span className="font-semibold text-white">{clipCount} clips</span>
            </div>
            <input
              type="range"
              min={5}
              max={10}
              step={1}
              value={clipCount}
              disabled={isProcessing || submitting}
              onChange={(e) => setClipCount(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[#FF5733]"
            />
            <div className="flex justify-between text-[10px] text-zinc-500">
              <span>5</span>
              <span>7</span>
              <span>10</span>
            </div>
          </div>

          {/* Reframing mode */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-300">9:16 Reframing</span>
            <select
              value={layoutMode}
              disabled={isProcessing || submitting}
              onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
              className="w-full rounded-xl border border-white/12 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF5733]"
            >
              <option value="auto">Auto (Track / Dual-Split)</option>
              <option value="crop">Smart Subject Crop</option>
              <option value="blur">Centered + Blur Backdrop</option>
              <option value="split">Dual-Speaker Split Stack</option>
            </select>
          </div>

          {/* Subtitles toggle */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-300">Synchronized Subtitles</span>
            <button
              type="button"
              disabled={isProcessing || submitting}
              onClick={() => setBurnSubtitles((v) => !v)}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                burnSubtitles
                  ? 'border-[#FF5733]/50 bg-[#FF5733]/12 text-white'
                  : 'border-white/12 bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Subtitles className="h-4 w-4" />
                {burnSubtitles ? 'Burn into MP4' : 'SRT file only'}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                {burnSubtitles ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </div>

        {/* Export Quality Selector */}
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-zinc-300">Export Quality (1080×1920 H.264)</span>
            <span className="text-zinc-500">High preserves sharp detail from 1080p/4K sources</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-900/90 p-1">
            {QUALITY_OPTIONS.map((opt) => {
              const active = exportQuality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isProcessing || submitting}
                  onClick={() => setExportQuality(opt.id)}
                  className={`flex min-h-[42px] flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-colors ${
                    active
                      ? 'bg-[#FF5733] text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                  <span className={`text-[10px] leading-tight ${active ? 'text-white/85' : 'text-zinc-500'}`}>
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Error Alert */}
        {uiError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200 sm:text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{uiError}</span>
          </div>
        )}

        {/* Submit / Upload Progress */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-zinc-500">
            Exports real 1080×1920 MP4 · {formatQualityLabel(exportQuality)} · downloadable SRT captions.
          </p>
          <button
            type="submit"
            disabled={
              submitting ||
              isProcessing ||
              (sourceMode === 'upload' ? !selectedFile : !videoUrl.trim() || linkBlocked) ||
              health?.ffmpegAvailable === false
            }
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5733] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#FF6B4A] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {uploadPercent !== null ? `Uploading ${uploadPercent}%…` : 'Starting…'}
              </>
            ) : (
              <>
                <Scissors className="h-4 w-4" />
                Generate 9:16 Clips
              </>
            )}
          </button>
        </div>

        {uploadPercent !== null && (
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Uploading in 4 MB chunks (auto-retry enabled)</span>
              <span>{uploadDetail || `${uploadPercent}%`}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-[#FF5733] transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          </div>
        )}
      </form>

      {/* Active / Completed Job Status Card */}
      {job && (
        <section className="rounded-2xl border border-white/10 bg-[#111114] p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {job.status === 'completed' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                ) : job.status === 'failed' ? (
                  <AlertCircle className="h-5 w-5 text-red-400" />
                ) : (
                  <Loader2 className="h-5 w-5 animate-spin text-[#FF5733]" />
                )}
                <h2 className="text-base font-semibold text-white">{job.stageLabel}</h2>
                <span className="text-xs font-medium text-zinc-400">{job.progress}%</span>
              </div>
              <p className="text-xs text-zinc-400 sm:text-sm">{job.message}</p>
              <p className="text-[11px] text-zinc-500">
                Source: {job.sourceName}
                {job.sourceWidth > 0 && job.sourceHeight > 0
                  ? ` · ${job.sourceWidth}×${job.sourceHeight}`
                  : ''}
                {job.sourceDuration > 0 ? ` · ${formatTime(job.sourceDuration)}` : ''}
                {job.analyzedDuration > 0 && job.sourceDuration > job.analyzedDuration + 2
                  ? ` (analyzed first ${formatTime(job.analyzedDuration)})`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleDeleteJob()}
              disabled={deleting}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-red-500/40 hover:text-red-300"
            >
              {deleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : job.status === 'failed' ? (
                <RotateCcw className="h-3.5 w-3.5" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              {job.status === 'failed' ? 'Clear & Retry' : 'Clear Job'}
            </button>
          </div>

          {/* Progress Bar */}
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all duration-300 ${
                job.status === 'failed'
                  ? 'bg-red-500'
                  : job.status === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-[#FF5733]'
              }`}
              style={{ width: `${Math.max(2, job.progress)}%` }}
            />
          </div>

          {/* Stage Stepper */}
          <div className="mt-4 grid grid-cols-5 gap-1.5 text-center">
            {PIPELINE_STEPS.map((step, idx) => {
              const done = currentStepIdx > idx || job.status === 'completed';
              const active = !done && currentStepIdx === idx && job.status !== 'failed';
              return (
                <div
                  key={step.key}
                  className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-medium sm:text-xs ${
                    done
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : active
                        ? 'border-[#FF5733]/40 bg-[#FF5733]/12 text-[#FF9B85]'
                        : 'border-white/5 bg-zinc-900/60 text-zinc-500'
                  }`}
                >
                  {step.label}
                </div>
              );
            })}
          </div>

          {/* Failed detail */}
          {job.status === 'failed' && job.error && (
            <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200 sm:text-sm">
              {job.error}
            </div>
          )}

          {/* Transcript Preview Snippet */}
          {job.transcriptSnippet && (
            <div className="mt-4 rounded-xl border border-white/8 bg-zinc-950/70 p-3">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Detected Speech Sample
              </p>
              <p className="line-clamp-2 text-xs text-zinc-300">
                “{job.transcriptSnippet}”
              </p>
            </div>
          )}
        </section>
      )}

      {/* Individual Generated 9:16 Clips Grid */}
      {job && job.clips.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white sm:text-xl">
              Generated Clips ({job.clips.length})
            </h2>
            <span className="text-xs text-zinc-400">
              Ready in 1080×1920 vertical MP4
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {job.clips.map((clip) => (
              <article
                key={clip.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111114]"
              >
                {/* 9:16 Memory-Safe Single-Decoder Preview */}
                <div className="relative mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden bg-black sm:max-w-none">
                  {playingClipId === clip.id ? (
                    <video
                      key={clip.id}
                      src={clip.videoUrl}
                      controls
                      autoPlay
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPlayingClipId(clip.id)}
                      className="group relative flex h-full w-full items-center justify-center bg-zinc-950"
                      aria-label={`Play clip ${clip.index}: ${clip.title}`}
                    >
                      {clip.thumbUrl ? (
                        <img
                          src={clip.thumbUrl}
                          alt={clip.title}
                          loading="lazy"
                          className="h-full w-full object-cover opacity-90 transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <Film className="h-10 w-10 text-zinc-600" />
                      )}
                      <span className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/25 backdrop-blur-sm transition-transform group-hover:scale-105">
                        <Play className="ml-0.5 h-6 w-6 fill-white" />
                      </span>
                    </button>
                  )}
                  <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className="rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                      #{clip.index}
                    </span>
                    <span className="rounded-md bg-[#FF5733]/90 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {clip.score} Score
                    </span>
                  </div>
                </div>

                {/* Clip Metadata & Downloads */}
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="space-y-1">
                    <h3 className="line-clamp-2 text-sm font-semibold text-white">
                      {clip.title}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {formatTime(clip.startTime)} – {formatTime(clip.endTime)} ·{' '}
                      {Math.round(clip.duration)}s · {formatFileSize(clip.fileSizeBytes)}
                    </p>
                  </div>

                  <p className="line-clamp-2 text-xs leading-relaxed text-zinc-300">
                    {clip.reason}
                  </p>

                  <p className="text-[11px] text-zinc-500">
                    {clip.trackingLabel} · {formatQualityLabel(clip.exportQuality)} ·{' '}
                    {clip.subtitlesBurned ? 'Burned subtitles' : `${clip.segmentCount} SRT cues`}
                  </p>

                  <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                    <a
                      href={clip.downloadUrl}
                      download
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF5733] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF6B4A]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export MP4
                    </a>
                    <a
                      href={clip.srtUrl}
                      download
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Subtitles SRT
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default AutoClipperModule;
