import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Download,
  ExternalLink,
  Loader2,
  MoveHorizontal,
  Radio,
  Square,
  Video,
} from 'lucide-react';
import {
  BrandKit,
  CaptionStyle,
  LayoutMode,
  SafeZoneMode,
  VideoProject,
} from '../types';
import { CaptionOverlay } from './CaptionRenderer';
import {
  convertWebmBlobToMp4,
  drawCaptionOnCanvas,
  triggerDownload,
} from '../utils/media';

interface LiveStreamStudioProps {
  liveProject: VideoProject | null;
  captionStyle: CaptionStyle;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  safeZone: SafeZoneMode;
  onSafeZoneChange: (mode: SafeZoneMode) => void;
  hookBanner: string;
  onHookBannerChange: (text: string) => void;
  brandKit: BrandKit;
  clipCount: number;
  onClipCountChange: (count: number) => void;
  onAnalyzeLive: (url: string, count?: number) => Promise<void>;
  isAnalyzing: boolean;
  error: string | null;
}

export const LiveStreamStudio: React.FC<LiveStreamStudioProps> = ({
  liveProject,
  captionStyle,
  layoutMode,
  onLayoutModeChange,
  safeZone,
  onSafeZoneChange,
  hookBanner,
  onHookBannerChange,
  brandKit,
  clipCount,
  onClipCountChange,
  onAnalyzeLive,
  isAnalyzing,
  error,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [focalX, setFocalX] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [liveCaptionText, setLiveCaptionText] = useState('LIVE NOW — DROP YOUR QUESTION');
  const [showCaption, setShowCaption] = useState(true);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);

  // Rolling 60-second Replay Buffer state
  const [bufferActive, setBufferActive] = useState(false);
  const [bufferSeconds, setBufferSeconds] = useState(0);
  const [savingReplay, setSavingReplay] = useState(false);
  const bufferRecorderRef = useRef<MediaRecorder | null>(null);
  const bufferStopRef = useRef(false);
  const bufferInitChunkRef = useRef<Blob | null>(null);
  const bufferChunksRef = useRef<Array<{ ts: number; blob: Blob }>>([]);
  const bufferMimeRef = useRef<string>('video/webm');
  const bufferTimerRef = useRef<number | null>(null);

  const hlsVideoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const stopFlagRef = useRef(false);

  const hlsUrl = liveProject?.liveInfo?.hlsUrl || (liveProject?.isHlsStream ? liveProject.sourceUrl : undefined);
  const directUrl = liveProject?.isDirectVideo ? liveProject.sourceUrl : undefined;
  const playableLiveSrc = hlsUrl || directUrl;

  useEffect(() => {
    if (!liveProject?.clips?.[0]) return;
    setFocalX(liveProject.clips[0].focalX || 50);
    if (liveProject.clips[0].hookLine) {
      setLiveCaptionText(liveProject.clips[0].hookLine);
    }
  }, [liveProject?.id]);

  // Attach HLS.js for real .m3u8 live streams
  useEffect(() => {
    const video = hlsVideoRef.current;
    if (!video || !playableLiveSrc) return;

    let hls: Hls | null = null;
    if (hlsUrl && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
    } else {
      video.src = playableLiveSrc;
      video.play().catch(() => {});
    }

    return () => {
      hls?.destroy();
    };
  }, [playableLiveSrc, hlsUrl]);

  useEffect(() => {
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (bufferTimerRef.current) window.clearInterval(bufferTimerRef.current);
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const stopReplayBuffer = () => {
    bufferStopRef.current = true;
    try {
      if (bufferRecorderRef.current?.state === 'recording') {
        bufferRecorderRef.current.stop();
      }
    } catch {
      // Ignore already stopped recorder
    }
    bufferRecorderRef.current = null;
    if (bufferTimerRef.current) {
      window.clearInterval(bufferTimerRef.current);
      bufferTimerRef.current = null;
    }
    setBufferActive(false);
  };

  const drawLiveFrameToCanvas = (
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    width: number,
    height: number
  ) => {
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, height);

    if (layoutMode === 'blur') {
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.5)';
      const bgScale = Math.max(width / vw, height / vh) * 1.15;
      ctx.drawImage(video, (width - vw * bgScale) / 2, (height - vh * bgScale) / 2, vw * bgScale, vh * bgScale);
      ctx.restore();
      const fitW = width * 0.96 * zoom;
      const fitH = (vh / vw) * fitW;
      ctx.drawImage(video, (width - fitW) / 2, (height - fitH) / 2, fitW, fitH);
    } else if (layoutMode === 'split') {
      const halfH = height / 2;
      const leftSrcW = Math.min(vw, (vh * width) / halfH);
      const leftSx = Math.max(0, Math.min(vw - leftSrcW, (focalX / 100) * vw - leftSrcW / 2));
      ctx.drawImage(video, leftSx, 0, leftSrcW, vh, 0, 0, width, halfH);
      const altFocal = focalX > 50 ? 22 : 78;
      const rightSx = Math.max(0, Math.min(vw - leftSrcW, (altFocal / 100) * vw - leftSrcW / 2));
      ctx.drawImage(video, rightSx, 0, leftSrcW, vh, 0, halfH, width, halfH);
    } else {
      const targetAspect = width / height;
      const baseCropW = Math.min(vw, vh * targetAspect) / zoom;
      const baseCropH = Math.min(vh, vw / targetAspect) / zoom;
      const sx = Math.max(0, Math.min(vw - baseCropW, (focalX / 100) * vw - baseCropW / 2));
      const sy = Math.max(0, (vh - baseCropH) / 2);
      ctx.drawImage(video, sx, sy, baseCropW, baseCropH, 0, 0, width, height);
    }

    if (hookBanner.trim()) {
      ctx.fillStyle = brandKit.enabled ? brandKit.accentColor || '#FF5733' : '#FF5733';
      ctx.fillRect(60, 82, width - 120, 56);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 30px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hookBanner.trim().toUpperCase(), width / 2, 110, width - 140);
    }

    if (brandKit.enabled && brandKit.handle.trim()) {
      ctx.save();
      ctx.globalAlpha = brandKit.opacity;
      ctx.font = '600 22px "DM Sans", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 6;
      const isLeft = brandKit.position === 'top-left' || brandKit.position === 'bottom-left';
      const isTop = brandKit.position === 'top-left' || brandKit.position === 'top-right';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText(
        brandKit.handle.trim(),
        isLeft ? 28 : width - 28,
        isTop ? 36 : height - 38
      );
      ctx.restore();
    }

    if (showCaption && liveCaptionText.trim()) {
      drawCaptionOnCanvas(ctx, width, height, liveCaptionText, captionStyle, 0.5);
    }
  };

  const handleToggleReplayBuffer = () => {
    if (bufferActive) {
      stopReplayBuffer();
      return;
    }

    const video = hlsVideoRef.current;
    if (!video || !playableLiveSrc) return;
    setRecordError(null);

    try {
      const width = 720;
      const height = 1280;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      bufferMimeRef.current = mimeType;
      bufferInitChunkRef.current = null;
      bufferChunksRef.current = [];

      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_800_000 });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size === 0) return;
        const now = Date.now();
        if (!bufferInitChunkRef.current) {
          bufferInitChunkRef.current = ev.data;
        } else {
          bufferChunksRef.current.push({ ts: now, blob: ev.data });
          const cutoff = now - 65_000;
          while (bufferChunksRef.current.length > 0 && bufferChunksRef.current[0].ts < cutoff) {
            bufferChunksRef.current.shift();
          }
        }
      };

      bufferStopRef.current = false;
      bufferRecorderRef.current = recorder;
      recorder.start(1000);
      setBufferActive(true);
      setBufferSeconds(0);
      bufferTimerRef.current = window.setInterval(() => {
        setBufferSeconds((s) => Math.min(60, s + 1));
      }, 1000);

      const loop = () => {
        if (bufferStopRef.current) return;
        drawLiveFrameToCanvas(ctx, video, width, height);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    } catch (err) {
      setRecordError(
        err instanceof Error
          ? err.message
          : 'Stream blocks Replay Buffer (CORS). Use a CORS-enabled .m3u8 feed.'
      );
      stopReplayBuffer();
    }
  };

  const handleSaveReplayClip = async (windowSec: 30 | 60) => {
    if (!bufferInitChunkRef.current || bufferChunksRef.current.length === 0) {
      setRecordError('Replay buffer is still filling up — wait a few seconds.');
      return;
    }
    setSavingReplay(true);
    setRecordError(null);
    try {
      const cutoff = Date.now() - windowSec * 1000;
      const tail = bufferChunksRef.current
        .filter((c) => c.ts >= cutoff)
        .map((c) => c.blob);
      const parts = [bufferInitChunkRef.current, ...tail];
      const webmBlob = new Blob(parts, { type: bufferMimeRef.current });

      let finalBlob = webmBlob;
      let ext = 'webm';
      try {
        finalBlob = await convertWebmBlobToMp4(webmBlob);
        ext = 'mp4';
      } catch {
        // Fallback to WebM if server encoder unavailable
      }
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      const url = URL.createObjectURL(finalBlob);
      setRecordedUrl(url);
      triggerDownload(url, `live_replay_${windowSec}s_${Date.now()}.${ext}`);
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : 'Failed to save replay clip.');
    } finally {
      setSavingReplay(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    await onAnalyzeLive(urlInput.trim(), clipCount);
  };

  const handleToggleRecord = () => {
    if (isRecording) {
      stopFlagRef.current = true;
      recorderRef.current?.stop();
      setIsRecording(false);
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      return;
    }

    const video = hlsVideoRef.current;
    if (!video || !playableLiveSrc) return;
    setRecordError(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    try {
      const width = 720;
      const height = 1280;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        triggerDownload(url, `live_9x16_${Date.now()}.webm`);
      };

      stopFlagRef.current = false;
      recorderRef.current = recorder;
      recorder.start(150);
      setIsRecording(true);
      setRecordSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);

      const drawLoop = () => {
        if (stopFlagRef.current) return;
        drawLiveFrameToCanvas(ctx, video, width, height);
        requestAnimationFrame(drawLoop);
      };
      requestAnimationFrame(drawLoop);
    } catch (err) {
      setRecordError(
        err instanceof Error
          ? err.message
          : 'This stream blocks canvas recording (CORS). Use OBS or a CORS-enabled .m3u8 feed.'
      );
      setIsRecording(false);
    }
  };

  const renderVerticalEmbed = () => {
    if (!liveProject?.liveInfo) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-zinc-900 to-black px-6 text-center">
          <Radio className="h-8 w-8 text-[#FF5733]" />
          <p className="font-display text-base font-semibold text-white">
            Paste a live stream link
          </p>
          <p className="text-xs text-zinc-400">
            Supports YouTube Live, Twitch, Kick, and direct .m3u8 HLS streams framed live in 9:16.
          </p>
        </div>
      );
    }

    const { platform, embedId } = liveProject.liveInfo;
    const twitchParent = typeof window !== 'undefined' ? window.location.hostname : 'localhost';

    if (playableLiveSrc) {
      return (
        <video
          ref={hlsVideoRef}
          controls
          playsInline
          crossOrigin="anonymous"
          style={{
            objectPosition: `${focalX}% 50%`,
            transform: layoutMode === 'blur' ? undefined : `scale(${zoom})`,
          }}
          className={`h-full w-full ${layoutMode === 'blur' ? 'object-contain relative z-10' : 'object-cover'}`}
        />
      );
    }

    if (platform === 'youtube' && embedId) {
      const src = `https://www.youtube.com/embed/${embedId}?autoplay=1&rel=0&modestbranding=1`;
      return (
        <div className="relative h-full w-full overflow-hidden bg-black">
          <iframe
            title={liveProject.title}
            src={src}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="absolute top-1/2 left-1/2 border-0 transition-transform duration-150"
            style={
              layoutMode === 'blur'
                ? {
                    width: '100%',
                    height: '56.25%',
                    transform: `translate(-50%, -50%) scale(${zoom})`,
                  }
                : {
                    width: '316%',
                    height: '100%',
                    transform: `translate(-${focalX}%, -50%) scale(${zoom})`,
                  }
            }
          />
        </div>
      );
    }

    if (platform === 'twitch' && embedId) {
      const query = embedId.startsWith('video:')
        ? `video=${embedId.replace('video:', '')}`
        : `channel=${embedId}`;
      const src = `https://player.twitch.tv/?${query}&parent=${twitchParent}&muted=false`;
      return (
        <div className="relative h-full w-full overflow-hidden bg-black">
          <iframe
            title={liveProject.title}
            src={src}
            allowFullScreen
            className="absolute top-1/2 left-1/2 border-0"
            style={
              layoutMode === 'blur'
                ? { width: '100%', height: '56.25%', transform: `translate(-50%, -50%) scale(${zoom})` }
                : { width: '316%', height: '100%', transform: `translate(-${focalX}%, -50%) scale(${zoom})` }
            }
          />
        </div>
      );
    }

    if (platform === 'kick' && embedId) {
      return (
        <div className="relative h-full w-full overflow-hidden bg-black">
          <iframe
            title={liveProject.title}
            src={`https://player.kick.com/${embedId}`}
            allowFullScreen
            className="absolute top-1/2 left-1/2 border-0"
            style={
              layoutMode === 'blur'
                ? { width: '100%', height: '56.25%', transform: `translate(-50%, -50%) scale(${zoom})` }
                : { width: '316%', height: '100%', transform: `translate(-${focalX}%, -50%) scale(${zoom})` }
            }
          />
        </div>
      );
    }

    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-zinc-950 px-6 text-center">
        <Video className="h-8 w-8 text-zinc-500" />
        <p className="text-sm font-medium text-zinc-200">{liveProject.title}</p>
        <p className="text-xs text-zinc-400">
          This stream host cannot be embedded directly inside a 9:16 iframe. Open it directly or paste its HLS (.m3u8) URL.
        </p>
        {liveProject.sourceUrl && (
          <a
            href={liveProject.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
          >
            Open stream
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Intake */}
      <div className="space-y-4 border-b border-white/10 pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              Live Stream to 9:16 Converter
            </h1>
            <p className="text-sm text-zinc-400">
              Convert any YouTube Live, Twitch, Kick, or direct `.m3u8` HLS live stream into a vertical 9:16 feed with animated captions, hook banner, and social safe zones.
            </p>
          </div>
          <span className="text-xs text-zinc-500">
            YouTube Live · Twitch · Kick · HLS (.m3u8)
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Radio className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#FF5733]" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste YouTube Live, Twitch, Kick, or .m3u8 live stream URL..."
              className="h-12 w-full rounded-lg border border-white/12 bg-[#111114] pr-4 pl-10 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
            />
          </div>
          <select
            value={clipCount}
            onChange={(e) => onClipCountChange(Number(e.target.value))}
            aria-label="Number of live clips to generate"
            className="h-12 rounded-lg border border-white/12 bg-[#111114] px-3 text-sm text-zinc-200 focus:border-[#FF5733] focus:outline-none shrink-0"
          >
            {[3, 5, 8, 10, 12, 15].map((n) => (
              <option key={n} value={n}>
                {n} clips
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={isAnalyzing}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-5 text-sm font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Connecting Live...
              </>
            ) : (
              'Convert Live to 9:16'
            )}
          </button>
        </form>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}
      </div>

      {/* Main 2-column Live Vertical Converter Stage */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[340px_1fr]">
        {/* Left: Live 9:16 Phone Monitor */}
        <div className="mx-auto flex w-full max-w-[330px] flex-col items-center gap-3">
          <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-white/15 bg-black shadow-2xl">
            {/* Soft blur backdrop for blur layout mode */}
            {layoutMode === 'blur' && liveProject?.thumbnailUrl && (
              <img
                src={liveProject.thumbnailUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-2xl"
              />
            )}

            {renderVerticalEmbed()}

            {/* Optional Top Hook Banner */}
            {hookBanner.trim() && (
              <div className="pointer-events-none absolute top-9 right-4 left-4 z-20 flex justify-center">
                <div
                  className="rounded-lg px-3.5 py-1.5 text-center font-display text-xs font-bold tracking-wide text-white uppercase shadow-lg"
                  style={{
                    backgroundColor: brandKit.enabled
                      ? brandKit.accentColor || '#FF5733'
                      : '#FF5733',
                  }}
                >
                  {hookBanner}
                </div>
              </div>
            )}

            {/* Brand Kit Watermark Overlay */}
            {brandKit.enabled && (brandKit.logoDataUrl || brandKit.handle.trim()) && (
              <div
                className={`pointer-events-none absolute z-20 flex items-center gap-1.5 ${
                  brandKit.position === 'top-left'
                    ? 'top-3 left-3'
                    : brandKit.position === 'top-right'
                      ? 'top-3 right-3'
                      : brandKit.position === 'bottom-left'
                        ? 'bottom-3 left-3'
                        : 'bottom-3 right-3'
                }`}
                style={{ opacity: brandKit.opacity }}
              >
                {brandKit.logoDataUrl && (
                  <img
                    src={brandKit.logoDataUrl}
                    alt=""
                    className="h-5 w-5 rounded object-contain"
                  />
                )}
                {brandKit.handle.trim() && (
                  <span className="text-[11px] font-semibold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {brandKit.handle}
                  </span>
                )}
              </div>
            )}

            {/* Live animated caption overlay */}
            {showCaption && liveCaptionText.trim() && (
              <div className="pointer-events-none absolute right-0 bottom-[15%] left-0 z-20 flex justify-center px-3">
                <CaptionOverlay
                  styleDef={captionStyle}
                  text={liveCaptionText}
                  progress={0.45}
                />
              </div>
            )}

            {/* Social Platform Safe Zone Guides */}
            {safeZone !== 'off' && (
              <div className="pointer-events-none absolute inset-0 z-30 border-2 border-dashed border-amber-400/50">
                <div className="absolute right-2 bottom-20 flex w-10 flex-col items-center gap-3 text-[10px] font-medium text-amber-300/80">
                  <span className="h-8 w-8 rounded-full border border-dashed border-amber-300/70" />
                  <span className="h-8 w-8 rounded-full border border-dashed border-amber-300/70" />
                  <span className="h-8 w-8 rounded-full border border-dashed border-amber-300/70" />
                </div>
                <div className="absolute right-14 bottom-4 left-3 h-14 rounded border border-dashed border-amber-300/60 bg-amber-400/5 p-1.5 text-[10px] uppercase tracking-wide text-amber-300/80">
                  {safeZone} UI safe zone
                </div>
              </div>
            )}
          </div>

          {playableLiveSrc ? (
            <div className="flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={handleToggleRecord}
                className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-white transition-colors ${
                  isRecording
                    ? 'bg-red-600 hover:bg-red-500'
                    : 'bg-[#FF5733] hover:bg-[#FF6B4A]'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    Stop & Save Live Clip ({recordSeconds}s)
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    Record Live 9:16 Clip (.webm)
                  </>
                )}
              </button>

              {/* Rolling 60-Second Replay Buffer */}
              <div className="space-y-2 rounded-lg border border-white/10 bg-[#111114] p-2.5">
                <button
                  type="button"
                  onClick={handleToggleReplayBuffer}
                  className={`h-8 w-full rounded-md text-xs font-medium transition-colors ${
                    bufferActive
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                  }`}
                >
                  {bufferActive
                    ? `Replay Buffer Active (${bufferSeconds}s / 60s) — Stop`
                    : 'Start Live Replay Buffer (Last 30s/60s)'}
                </button>
                {bufferActive && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={savingReplay}
                      onClick={() => handleSaveReplayClip(30)}
                      className="h-8 rounded-md bg-[#FF5733] text-xs font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-50"
                    >
                      {savingReplay ? 'Saving...' : 'Save Last 30s'}
                    </button>
                    <button
                      type="button"
                      disabled={savingReplay}
                      onClick={() => handleSaveReplayClip(60)}
                      className="h-8 rounded-md border border-white/15 bg-white/[0.06] text-xs font-semibold text-white hover:bg-white/[0.12] disabled:opacity-50"
                    >
                      {savingReplay ? 'Saving...' : 'Save Last 60s'}
                    </button>
                  </div>
                )}
              </div>

              {recordError && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {recordError}
                </p>
              )}
              {recordedUrl && (
                <a
                  href={recordedUrl}
                  download={`live_9x16_${Date.now()}.mp4`}
                  className="text-center text-xs font-medium text-emerald-300 underline"
                >
                  Download saved live clip again
                </a>
              )}
            </div>
          ) : (
            <p className="text-center text-xs text-zinc-500">
              Live iframe previews crop directly inside 9:16. Paste a CORS-enabled `.m3u8` HLS stream for direct recording & the 30s/60s Replay Buffer.
            </p>
          )}
        </div>

        {/* Right: Framing, Layout & Live Overlay Controls */}
        <div className="space-y-6 rounded-xl border border-white/10 bg-[#111114] p-6">
          <div className="space-y-1 border-b border-white/10 pb-4">
            <h2 className="font-display text-lg font-semibold text-white">
              {liveProject?.title || 'Live 9:16 Framing Controls'}
            </h2>
            <p className="text-xs text-zinc-400">
              {liveProject
                ? `${liveProject.channel} · ${liveProject.liveInfo?.platform?.toUpperCase() || 'LIVE'} · Live 9:16 Output`
                : 'Customize how your horizontal 16:9 live broadcast fills the vertical 9:16 screen.'}
            </p>
          </div>

          {/* 9:16 Layout Mode */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-300">Vertical Layout Mode</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'crop', label: 'Smart Crop' },
                  { id: 'blur', label: 'Blur Fit' },
                  { id: 'split', label: 'Dual Split' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onLayoutModeChange(m.id)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    layoutMode === m.id
                      ? 'border-[#FF5733] bg-[#FF5733]/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Horizontal Focus & Zoom */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-xs text-zinc-300">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <MoveHorizontal className="h-3.5 w-3.5" />
                  Crop Focus (X)
                </span>
                <span className="font-mono-num text-zinc-400">{focalX}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={85}
                value={focalX}
                onChange={(e) => setFocalX(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[#FF5733]"
              />
            </label>

            <label className="space-y-2 text-xs text-zinc-300">
              <div className="flex items-center justify-between">
                <span>Live Zoom</span>
                <span className="font-mono-num text-zinc-400">{zoom.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1}
                max={1.8}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[#FF5733]"
              />
            </label>
          </div>

          {/* Top Hook Banner */}
          <div className="space-y-1.5">
            <label htmlFor="live-hook-banner" className="text-xs font-medium text-zinc-300">
              Top Hook Banner
            </label>
            <input
              id="live-hook-banner"
              type="text"
              value={hookBanner}
              onChange={(e) => onHookBannerChange(e.target.value)}
              placeholder="e.g. WAIT FOR THE FINAL ROUND"
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090B] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
            />
          </div>

          {/* Live Caption Overlay Text */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="live-caption-text" className="text-xs font-medium text-zinc-300">
                Live Caption Overlay ({captionStyle.name})
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={showCaption}
                  onChange={(e) => setShowCaption(e.target.checked)}
                  className="accent-[#FF5733]"
                />
                Visible
              </label>
            </div>
            <input
              id="live-caption-text"
              type="text"
              value={liveCaptionText}
              onChange={(e) => setLiveCaptionText(e.target.value)}
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090B] px-3 text-sm text-white focus:border-[#FF5733] focus:outline-none"
            />
          </div>

          {/* Safe Zones */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-300">Platform Safe Zone Overlay</p>
            <div className="flex flex-wrap gap-1.5">
              {(['off', 'reels', 'shorts', 'tiktok'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onSafeZoneChange(sz)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    safeZone === sz
                      ? 'bg-amber-400 text-zinc-950'
                      : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* AI Suggested Live Highlight Ideas */}
          {liveProject?.clips && liveProject.clips.length > 0 && (
            <div className="space-y-2.5 border-t border-white/10 pt-4">
              <p className="text-xs font-medium text-zinc-300">
                AI-Suggested Live Callout Presets
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {liveProject.clips.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setLiveCaptionText(c.hookLine || c.title);
                      onHookBannerChange(c.title.toUpperCase());
                      setFocalX(c.focalX || 50);
                    }}
                    className="rounded-lg border border-white/10 bg-[#09090B] p-3 text-left transition-colors hover:border-[#FF5733]"
                  >
                    <p className="text-xs font-semibold text-white">{c.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">
                      {c.hookLine || c.reason}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
