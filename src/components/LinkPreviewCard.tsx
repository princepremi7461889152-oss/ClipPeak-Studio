import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Loader2, Play, Radio, Scissors, Share2, X } from 'lucide-react';
import { LayoutMode } from '../types';
import {
  CobaltDownloadResult,
  CobaltQuality,
  copyVideoLink,
  requestCobaltDownload,
  shareVideoLink,
  triggerExternalDownload,
} from '../utils/cobalt';
import { formatTime } from '../utils/media';

export interface LinkPreviewData {
  url: string;
  title: string;
  channel: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  youtubeId?: string | null;
  vimeoId?: string | null;
  isDirectVideo?: boolean;
  isHlsStream?: boolean;
  isLive?: boolean;
  platform: 'youtube' | 'vimeo' | 'twitch' | 'kick' | 'hls' | 'direct' | 'other';
  embedId?: string;
  channelName?: string;
}

export type ClipLengthPreset = 'short' | 'medium' | 'long';

interface LinkPreviewCardProps {
  preview: LinkPreviewData | null;
  loading: boolean;
  clipCount: number;
  onClipCountChange: (count: number) => void;
  clipLength: ClipLengthPreset;
  onClipLengthChange: (len: ClipLengthPreset) => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  isStarting: boolean;
  onStartClipping: () => void;
  onClear: () => void;
}

export const LinkPreviewCard: React.FC<LinkPreviewCardProps> = ({
  preview,
  loading,
  clipCount,
  onClipCountChange,
  clipLength,
  onClipLengthChange,
  layoutMode,
  onLayoutModeChange,
  isStarting,
  onStartClipping,
  onClear,
}) => {
  const [cobaltLoading, setCobaltLoading] = useState(false);
  const [cobaltQuality, setCobaltQuality] = useState<CobaltQuality>('720');
  const [cobaltError, setCobaltError] = useState<string | null>(null);
  const [cobaltResult, setCobaltResult] = useState<CobaltDownloadResult | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  useEffect(() => {
    setCobaltError(null);
    setCobaltResult(null);
    setCopiedFeedback(false);
  }, [preview?.url]);

  if (!loading && !preview) return null;

  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';

  const handleShareLink = async () => {
    if (!preview?.url) return;
    const outcome = await shareVideoLink(preview.url, preview.title);
    if (outcome === 'copied') {
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2200);
    }
  };

  const handleCopyLink = async () => {
    if (!preview?.url) return;
    const ok = await copyVideoLink(preview.url);
    if (ok) {
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2200);
    }
  };

  const handleCobaltDownload = async (mode: 'auto' | 'audio' = 'auto') => {
    if (!preview?.url) return;
    setCobaltError(null);
    setCobaltResult(null);
    setCobaltLoading(true);
    try {
      const res = await requestCobaltDownload({
        url: preview.url,
        videoQuality: cobaltQuality,
        downloadMode: mode,
      });
      setCobaltResult(res);
      if (res.status === 'redirect' || res.status === 'tunnel') {
        triggerExternalDownload(res.url, res.filename);
      }
    } catch (err) {
      setCobaltError(
        err instanceof Error ? err.message : 'Could not fetch video via Cobalt.'
      );
    } finally {
      setCobaltLoading(false);
    }
  };

  const renderEmbedPlayer = () => {
    if (loading || !preview) {
      return (
        <div className="flex aspect-video w-full items-center justify-center bg-black/80 text-sm text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF5733]" />
          Loading video preview...
        </div>
      );
    }

    if (preview.youtubeId) {
      return (
        <div className="aspect-video w-full overflow-hidden bg-black">
          <iframe
            src={`https://www.youtube.com/embed/${preview.youtubeId}?rel=0&modestbranding=1`}
            title={preview.title || 'Video preview'}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      );
    }

    if (preview.vimeoId) {
      return (
        <div className="aspect-video w-full overflow-hidden bg-black">
          <iframe
            src={`https://player.vimeo.com/video/${preview.vimeoId}`}
            title={preview.title || 'Vimeo preview'}
            className="h-full w-full"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        </div>
      );
    }

    if (preview.platform === 'twitch' && preview.embedId) {
      const src = preview.embedId.startsWith('video:')
        ? `https://player.twitch.tv/?video=${preview.embedId.replace('video:', '')}&parent=${host}`
        : `https://player.twitch.tv/?channel=${preview.embedId}&parent=${host}`;
      return (
        <div className="aspect-video w-full overflow-hidden bg-black">
          <iframe
            src={src}
            title={preview.title || 'Twitch live preview'}
            className="h-full w-full"
            allowFullScreen
          />
        </div>
      );
    }

    if (preview.platform === 'kick' && preview.channelName) {
      return (
        <div className="aspect-video w-full overflow-hidden bg-black">
          <iframe
            src={`https://player.kick.com/${preview.channelName}`}
            title={preview.title || 'Kick live preview'}
            className="h-full w-full"
            allowFullScreen
          />
        </div>
      );
    }

    if (preview.isDirectVideo) {
      return (
        <div className="aspect-video w-full overflow-hidden bg-black">
          <video
            src={preview.url}
            controls
            playsInline
            poster={preview.thumbnailUrl}
            className="h-full w-full object-contain"
          />
        </div>
      );
    }

    if (preview.thumbnailUrl) {
      return (
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <img
            src={preview.thumbnailUrl}
            alt={preview.title}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 flex items-center justify-center bg-black/35">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/70 text-white">
              <Play className="h-5 w-5 fill-current pl-0.5" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-zinc-950 px-4 text-center">
        <Play className="h-7 w-7 text-zinc-500" />
        <p className="text-sm font-medium text-zinc-200">{preview.title}</p>
        <p className="text-xs text-zinc-500">Video link ready — click Start Clipping below.</p>
      </div>
    );
  };

  return (
    <div className="overflow-hidden rounded-xl border border-[#FF5733]/35 bg-[#111114] shadow-2xl shadow-black/40">
      {/* Header bar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {preview?.isLive ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-red-400">
                <Radio className="h-3 w-3" />
                Live Stream
              </span>
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FF6B4A]">
                Video Ready
              </span>
            )}
            {preview?.platform && (
              <>
                <span className="text-zinc-600" aria-hidden="true">·</span>
                <span className="text-[11px] uppercase tracking-wider text-zinc-400">
                  {preview.platform}
                </span>
              </>
            )}
            {preview?.durationSeconds && preview.durationSeconds > 0 ? (
              <>
                <span className="text-zinc-600" aria-hidden="true">·</span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {formatTime(preview.durationSeconds)}
                </span>
              </>
            ) : null}
          </div>
          <h2 className="mt-0.5 truncate text-sm font-semibold text-white sm:text-base">
            {loading ? 'Fetching video details...' : preview?.title || 'Pasted Video'}
          </h2>
          {preview?.channel && (
            <p className="truncate text-xs text-zinc-400">{preview.channel}</p>
          )}
        </div>

        <button
          type="button"
          onClick={onClear}
          disabled={isStarting}
          aria-label="Dismiss video preview"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-50 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Embedded 16:9 playable video preview */}
      {renderEmbedPlayer()}

      {/* Clipping Operations Bar directly below the video */}
      <div className="space-y-3 border-t border-white/8 bg-[#0C0C0F] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* Clip count */}
          <div className="space-y-1.5">
            <label
              htmlFor="preview-clip-count"
              className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500"
            >
              Clips to generate
            </label>
            <select
              id="preview-clip-count"
              value={clipCount}
              onChange={(e) => onClipCountChange(Number(e.target.value))}
              disabled={isStarting}
              className="h-10 w-full rounded-lg border border-white/12 bg-[#16161B] px-3 text-sm text-white focus:border-[#FF5733] focus:outline-none disabled:opacity-50"
            >
              {[3, 5, 8, 10, 12, 15].map((n) => (
                <option key={n} value={n}>
                  {n} Peak Clips
                </option>
              ))}
            </select>
          </div>

          {/* Clip duration */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Clip length
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#16161B] p-1">
              {(
                [
                  { id: 'short', label: '15–30s' },
                  { id: 'medium', label: '30–45s' },
                  { id: 'long', label: '45–60s' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isStarting}
                  onClick={() => onClipLengthChange(opt.id)}
                  className={`h-8 rounded-md text-xs font-medium transition-colors ${
                    clipLength === opt.id
                      ? 'bg-[#FF5733] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 9:16 Layout mode */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              9:16 framing
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#16161B] p-1">
              {(
                [
                  { id: 'crop', label: 'Crop' },
                  { id: 'blur', label: 'Blur' },
                  { id: 'split', label: 'Split' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isStarting}
                  onClick={() => onLayoutModeChange(opt.id)}
                  className={`h-8 rounded-md text-xs font-medium transition-colors ${
                    layoutMode === opt.id
                      ? 'bg-[#FF5733] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Primary Start Clipping + Cobalt Download Actions */}
        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-zinc-500">
            {preview?.isLive
              ? 'Live stream ready — click Start to open in 9:16 Live Studio & generate highlight presets.'
              : `Video loaded. Click Start Clipping to detect the top ${clipCount} viral moments in 9:16.`}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {preview && !preview.isLive && !preview.isHlsStream && (
              <>
                <button
                  type="button"
                  disabled={loading || !preview}
                  onClick={handleShareLink}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5 text-[#FF6B4A]" />
                  Share
                </button>

                <button
                  type="button"
                  disabled={loading || !preview}
                  onClick={handleCopyLink}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {copiedFeedback ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-zinc-300" />
                      Copy Link
                    </>
                  )}
                </button>

                <div className="flex items-center gap-1 rounded-lg border border-white/12 bg-[#16161B] p-0.5">
                  <select
                    aria-label="Cobalt download quality"
                    value={cobaltQuality}
                    onChange={(e) => setCobaltQuality(e.target.value as CobaltQuality)}
                    disabled={cobaltLoading}
                    className="h-9 rounded-md bg-transparent px-2 text-xs text-zinc-300 focus:outline-none"
                  >
                    <option value="360">360p</option>
                    <option value="480">480p</option>
                    <option value="720">720p</option>
                    <option value="1080">1080p</option>
                  </select>
                  <button
                    type="button"
                    disabled={loading || cobaltLoading || !preview}
                    onClick={() => handleCobaltDownload('auto')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {cobaltLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Cobalt MP4
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              disabled={loading || isStarting || !preview}
              onClick={onStartClipping}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-6 text-sm font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {isStarting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Clipping {clipCount} Peaks...
                </>
              ) : (
                <>
                  <Scissors className="h-4 w-4" />
                  {preview?.isLive
                    ? `Start Live Clipping (${clipCount})`
                    : `Start Clipping (${clipCount} Clips)`}
                </>
              )}
            </button>
          </div>
        </div>

        {preview && !preview.isLive && !preview.isHlsStream && (
          <p className="text-[11px] text-zinc-500">
            Tap Share to send this link to any downloader app on your phone (or Copy Link to paste anywhere), then upload the MP4 here for exact captions &amp; export.
          </p>
        )}

        {cobaltError && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {cobaltError}
          </p>
        )}

        {cobaltResult && (cobaltResult.status === 'redirect' || cobaltResult.status === 'tunnel') && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <span className="truncate">Download ready: {cobaltResult.filename}</span>
            <a
              href={cobaltResult.url}
              download={cobaltResult.filename}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-100 underline underline-offset-2"
            >
              <Download className="h-3.5 w-3.5" />
              Save Video
            </a>
          </div>
        )}

        {cobaltResult?.status === 'picker' && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <span>Choose file:</span>
            {cobaltResult.items.map((item, idx) => (
              <a
                key={`${item.url}-${idx}`}
                href={item.url}
                download={item.filename}
                target="_blank"
                rel="noreferrer"
                className="rounded border border-emerald-400/40 bg-black/25 px-2.5 py-1 font-medium text-emerald-100 hover:bg-black/40"
              >
                {item.type} #{idx + 1}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
