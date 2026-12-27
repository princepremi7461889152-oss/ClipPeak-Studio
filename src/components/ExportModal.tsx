import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  Layers,
  Loader2,
  Share2,
  Subtitles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  BrandKit,
  CaptionStyle,
  ClipCandidate,
  DubTrack,
  ExportFormat,
  FaceKeyframe,
  LayoutMode,
  TranscriptSegment,
  VideoProject,
} from '../types';
import {
  CobaltDownloadResult,
  copyVideoLink,
  requestCobaltDownload,
  shareVideoLink,
  triggerExternalDownload,
} from '../utils/cobalt';
import {
  detectRtlText,
  downloadTextFile,
  exportVerticalClip,
  formatTime,
  segmentsToSrt,
  segmentsToVtt,
  triggerDownload,
} from '../utils/media';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  project: VideoProject;
  clip: ClipCandidate;
  captionStyle: CaptionStyle;
  focalX: number;
  faceCurve?: FaceKeyframe[];
  activeDub: DubTrack | null;
  activeSegments: TranscriptSegment[];
  dualSegments?: TranscriptSegment[];
  captionPosition: 'bottom' | 'center' | 'top';
  layoutMode: LayoutMode;
  autoZoom: boolean;
  hookBanner: string;
  originalVolume: number;
  dubVolume: number;
  brandKit: BrandKit;
  skipSilence: boolean;
  removeFillers: boolean;
  emojiPopups: boolean;
  autoSplitDual?: boolean;
  captionsEnabled: boolean;
  onToggleCaptionsEnabled: (val: boolean) => void;
  onAttachVideoFile: (file: File) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  project,
  clip,
  captionStyle,
  focalX,
  faceCurve,
  activeDub,
  activeSegments,
  dualSegments,
  captionPosition,
  layoutMode,
  autoZoom,
  hookBanner,
  originalVolume,
  dubVolume,
  brandKit,
  skipSilence,
  removeFillers,
  emojiPopups,
  autoSplitDual = true,
  captionsEnabled,
  onToggleCaptionsEnabled,
  onAttachVideoFile,
}) => {
  const [rendering, setRendering] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [exportedExt, setExportedExt] = useState<string>('mp4');
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [includeDubAudio, setIncludeDubAudio] = useState(Boolean(activeDub));
  const [cobaltLoading, setCobaltLoading] = useState(false);
  const [cobaltError, setCobaltError] = useState<string | null>(null);
  const [cobaltResult, setCobaltResult] = useState<CobaltDownloadResult | null>(null);
  const [ytDlpLoading, setYtDlpLoading] = useState(false);
  const [ytDlpError, setYtDlpError] = useState<string | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const lastExportedRef = useRef<string | null>(null);
  const attachFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setIncludeDubAudio(Boolean(activeDub));
    }
  }, [open, activeDub?.targetLanguageCode]);

  useEffect(() => {
    if (lastExportedRef.current) {
      URL.revokeObjectURL(lastExportedRef.current);
      lastExportedRef.current = null;
    }
    setExportedUrl(null);
    setExportError(null);
    setCobaltError(null);
    setCobaltResult(null);
    setYtDlpError(null);
    setProgress(0);
    setStatusLabel('');
  }, [
    clip.id,
    clip.startTime,
    clip.endTime,
    captionStyle.id,
    captionPosition,
    focalX,
    includeDubAudio,
    layoutMode,
    autoZoom,
    hookBanner,
    format,
    skipSilence,
    removeFillers,
    emojiPopups,
    captionsEnabled,
  ]);

  useEffect(() => {
    return () => {
      if (lastExportedRef.current) {
        URL.revokeObjectURL(lastExportedRef.current);
        lastExportedRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const canRenderVideo = Boolean(project.localVideoUrl || project.isDirectVideo);
  const safeSlug = clip.title.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  const isRtl =
    Boolean(includeDubAudio && activeDub?.rtl) ||
    activeSegments.some((s) => detectRtlText(s.text));

  const handleRenderVideo = async () => {
    const sourceUrl = project.localVideoUrl || project.sourceUrl;
    if (!sourceUrl) return;
    setExportError(null);
    if (lastExportedRef.current) {
      URL.revokeObjectURL(lastExportedRef.current);
      lastExportedRef.current = null;
    }
    setExportedUrl(null);
    setRendering(true);
    setBatchMode(false);
    setProgress(2);
    setStatusLabel('Preparing video export...');
    try {
      const result = await exportVerticalClip({
        videoUrl: sourceUrl,
        startTime: clip.startTime,
        endTime: clip.endTime,
        focalX,
        faceCurve,
        captionStyle: { ...captionStyle, position: captionPosition },
        segments: activeSegments,
        dualSegments,
        dubAudioUrl: includeDubAudio && activeDub ? activeDub.audioUrl : undefined,
        isRtl,
        layoutMode,
        autoZoom,
        hookBanner,
        originalVolume,
        dubVolume,
        format,
        brandKit,
        silenceRegions: project.silenceRegions,
        skipSilence,
        removeFillers,
        emojiPopups,
        autoSplitDual,
        showCaptions: captionsEnabled,
        onProgress: setProgress,
        onStatus: setStatusLabel,
      });
      lastExportedRef.current = result.blobUrl;
      setExportedExt(result.ext);
      setExportedUrl(result.blobUrl);
      triggerDownload(result.blobUrl, `${safeSlug}_9x16.${result.ext}`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to render this video clip.'
      );
    } finally {
      setRendering(false);
    }
  };

  const handleBatchExport = async () => {
    const sourceUrl = project.localVideoUrl || project.sourceUrl;
    if (!sourceUrl || project.clips.length === 0) return;
    setExportError(null);
    setRendering(true);
    setBatchMode(true);
    try {
      for (let i = 0; i < project.clips.length; i++) {
        const c = project.clips[i];
        setStatusLabel(`Clip ${i + 1} of ${project.clips.length}: ${c.title}`);
        setProgress(0);
        const res = await exportVerticalClip({
          videoUrl: sourceUrl,
          startTime: c.startTime,
          endTime: c.endTime,
          focalX: c.focalX,
          captionStyle: { ...captionStyle, position: captionPosition },
          segments: c.transcript,
          layoutMode,
          autoZoom,
          hookBanner,
          format,
          brandKit,
          silenceRegions: project.silenceRegions,
          skipSilence,
          removeFillers,
          emojiPopups,
          autoSplitDual,
          showCaptions: captionsEnabled,
          onProgress: setProgress,
        });
        const slug = c.title.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
        triggerDownload(res.blobUrl, `${slug}_peak${i + 1}_9x16.${res.ext}`);
        setTimeout(() => URL.revokeObjectURL(res.blobUrl), 8000);
      }
      setStatusLabel(`Exported all ${project.clips.length} peak clips`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Batch export stopped due to an error.'
      );
    } finally {
      setRendering(false);
      setBatchMode(false);
    }
  };

  const handleCobaltSourceDownload = async () => {
    if (!project.sourceUrl) return;
    setCobaltError(null);
    setCobaltResult(null);
    setCobaltLoading(true);
    try {
      const res = await requestCobaltDownload({
        url: project.sourceUrl,
        videoQuality: '720',
        downloadMode: 'auto',
      });
      setCobaltResult(res);
      if (res.status === 'redirect' || res.status === 'tunnel') {
        triggerExternalDownload(res.url, res.filename);
      }
    } catch (err) {
      setCobaltError(
        err instanceof Error ? err.message : 'Cobalt video download failed.'
      );
    } finally {
      setCobaltLoading(false);
    }
  };

  const handleShareLink = async () => {
    if (!project.sourceUrl) return;
    const outcome = await shareVideoLink(project.sourceUrl, project.title);
    if (outcome === 'copied') {
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2200);
    }
  };

  const handleCopyLink = async () => {
    if (!project.sourceUrl) return;
    const ok = await copyVideoLink(project.sourceUrl);
    if (ok) {
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2200);
    }
  };

  const handleYtDlpExport = async () => {
    if (!project.sourceUrl) return;
    setYtDlpError(null);
    setYtDlpLoading(true);
    try {
      const firstDual = faceCurve?.find((p) => (p.speakerCount ?? 1) >= 2);
      const res = await fetch('/api/ytdlp/export-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: project.sourceUrl,
          startTime: clip.startTime,
          endTime: clip.endTime,
          layoutMode,
          focalX,
          leftX: firstDual?.leftX,
          rightX: firstDual?.rightX,
          title: clip.title,
        }),
      });
      if (!res.ok) {
        let errMsg = `9:16 export failed (HTTP ${res.status}).`;
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (data?.error) errMsg = data.error;
        }
        throw new Error(errMsg);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      triggerDownload(blobUrl, `${safeSlug}_9x16.mp4`);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    } catch (err) {
      setYtDlpError(
        err instanceof Error ? err.message : 'yt-dlp 9:16 export failed.'
      );
    } finally {
      setYtDlpLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-white/12 bg-[#111114] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 id="export-modal-title" className="font-display text-xl font-semibold text-white">
              Export 9:16 Clip
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {clip.title} · {formatTime(clip.startTime)}–{formatTime(clip.endTime)} ·{' '}
              {layoutMode} layout · {captionsEnabled ? captionStyle.name : 'No Captions'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg bg-white/[0.04] px-3 py-2.5">
              <p className="text-zinc-500">Aspect</p>
              <p className="mt-0.5 font-mono-num font-medium text-white">9:16 (720×1280)</p>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-3 py-2.5">
              <p className="text-zinc-500">Framing</p>
              <p className="mt-0.5 font-medium capitalize text-white">
                {layoutMode} {autoZoom ? '· Zoom' : ''}
              </p>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-3 py-2.5">
              <p className="text-zinc-500">Audio</p>
              <p className="mt-0.5 truncate font-medium text-white">
                {activeDub && includeDubAudio
                  ? `${activeDub.targetLanguageName} Mix`
                  : project.sourceLanguage}
              </p>
            </div>
          </div>

          {activeDub && canRenderVideo && (
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#09090B] px-3.5 py-3 text-sm">
              <span className="text-zinc-200">
                Mix AI dubbed voice ({activeDub.targetLanguageName}) · BG {Math.round(originalVolume * 100)}%
              </span>
              <input
                type="checkbox"
                checked={includeDubAudio}
                onChange={(e) => setIncludeDubAudio(e.target.checked)}
                className="h-4 w-4 accent-[#FF5733]"
              />
            </label>
          )}

          {canRenderVideo && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-xs">
              <span className="text-zinc-300">Output format</span>
              <div className="flex items-center gap-1 rounded-md bg-white/[0.05] p-0.5">
                {(['mp4', 'webm'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold uppercase transition-colors ${
                      format === fmt
                        ? 'bg-[#FF5733] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {fmt === 'mp4' ? 'MP4 (H.264)' : 'WebM'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Burn Captions On / Off */}
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 text-zinc-200">
              <Subtitles className="h-3.5 w-3.5 text-[#FF5733]" />
              {captionsEnabled ? `Burn captions (${captionStyle.name})` : 'No captions (clean video)'}
            </span>
            <input
              type="checkbox"
              checked={captionsEnabled}
              onChange={(e) => onToggleCaptionsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#FF5733]"
            />
          </label>

          {canRenderVideo && (captionsEnabled || autoSplitDual || skipSilence || removeFillers || Boolean(faceCurve?.length) || (brandKit.enabled && Boolean(brandKit.handle || brandKit.logoDataUrl))) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-400">
              <span>Applied:</span>
              {captionsEnabled ? (
                <span className="text-emerald-300">Captions On</span>
              ) : (
                <span className="text-zinc-400">Captions Off</span>
              )}
              {captionsEnabled && emojiPopups ? <span className="text-emerald-300">Emoji Popups</span> : null}
              {autoSplitDual ? <span className="text-emerald-300">Auto-Split Dual</span> : null}
              {faceCurve?.length ? <span className="text-emerald-300">Auto Face-Track</span> : null}
              {skipSilence ? <span className="text-emerald-300">Silence Cut</span> : null}
              {removeFillers ? <span className="text-emerald-300">Filler Clean</span> : null}
              {brandKit.enabled && (brandKit.handle || brandKit.logoDataUrl) ? (
                <span className="text-emerald-300">Watermark</span>
              ) : null}
            </div>
          )}

          {canRenderVideo ? (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={rendering}
                onClick={handleRenderVideo}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-4 text-sm font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-60 transition-colors"
              >
                {rendering && !batchMode ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {statusLabel || 'Rendering'} ({progress}%)
                  </>
                ) : exportedUrl ? (
                  <>
                    <Check className="h-4 w-4" />
                    Exported (.{exportedExt}) — Render Again
                  </>
                ) : (
                  <>
                    <Film className="h-4 w-4" />
                    Render & Download 9:16 Clip (.{format})
                  </>
                )}
              </button>

              {project.clips.length > 1 && (
                <button
                  type="button"
                  disabled={rendering}
                  onClick={handleBatchExport}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] disabled:opacity-60 transition-colors"
                >
                  {rendering && batchMode ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5733]" />
                      {statusLabel} ({progress}%)
                    </>
                  ) : (
                    <>
                      <Layers className="h-3.5 w-3.5 text-[#FF5733]" />
                      Batch Export All {project.clips.length} Peak Clips (.{format})
                    </>
                  )}
                </button>
              )}

              {rendering && (
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-[#FF5733] transition-[width] duration-150"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Keep this tab active during rendering for smooth frames.
                  </p>
                </div>
              )}

              {exportError && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {exportError}
                </p>
              )}

              {exportedUrl && (
                <a
                  href={exportedUrl}
                  download={`${safeSlug}_9x16.${exportedExt}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save rendered .{exportedExt} again
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-white/10 bg-[#09090B] p-4">
              <p className="text-xs leading-relaxed text-zinc-300">
                YouTube blocks direct browser MP4 extraction. Select the source video file from your phone or PC to keep this exact clip ({formatTime(clip.startTime)}–{formatTime(clip.endTime)}), layout, and {captionsEnabled ? 'captions' : 'clean video'}, and export a downloadable 9:16 <span className="font-medium text-white">.mp4</span> right here.
              </p>
              <input
                ref={attachFileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onAttachVideoFile(f);
                  if (attachFileInputRef.current) attachFileInputRef.current.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => attachFileInputRef.current?.click()}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-4 text-sm font-semibold text-white hover:bg-[#FF6B4A] transition-colors"
              >
                <Upload className="h-4 w-4" />
                Attach Source Video to Export MP4
              </button>
              {project.sourceUrl && /^https?:\/\//i.test(project.sourceUrl) ? (
                <>
                  <button
                    type="button"
                    disabled={ytDlpLoading}
                    onClick={handleYtDlpExport}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#FF5733]/50 bg-[#FF5733]/12 px-3 text-xs font-semibold text-white hover:bg-[#FF5733]/25 disabled:opacity-60 transition-colors"
                  >
                    {ytDlpLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Downloading &amp; converting to 9:16 MP4...
                      </>
                    ) : (
                      <>
                        <Film className="h-3.5 w-3.5 text-[#FF6B4A]" />
                        Export 9:16 MP4 via yt-dlp ({layoutMode})
                      </>
                    )}
                  </button>
                  {ytDlpError && (
                    <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                      {ytDlpError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={handleShareLink}
                      className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] transition-colors"
                    >
                      <Share2 className="h-3.5 w-3.5 text-[#FF6B4A]" />
                      Share Link
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] transition-colors"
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

                    <button
                      type="button"
                      disabled={cobaltLoading}
                      onClick={handleCobaltSourceDownload}
                      className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.1] disabled:opacity-60 transition-colors"
                    >
                      {cobaltLoading ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Fetching...
                        </>
                      ) : (
                        <>
                          <Download className="h-3.5 w-3.5 text-[#FF5733]" />
                          Cobalt MP4
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Use Share Link to open this video in any downloader app on your phone, or Copy Link to paste it manually.
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  This is a built-in demo clip with no external link. Paste a real video link to see Share Link / Copy Link, or attach a video file above to export MP4.
                </p>
              )}
              {cobaltError && (
                <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  {cobaltError}
                </p>
              )}
              {cobaltResult && (cobaltResult.status === 'redirect' || cobaltResult.status === 'tunnel') && (
                <a
                  href={cobaltResult.url}
                  download={cobaltResult.filename}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save {cobaltResult.filename}
                </a>
              )}
              {cobaltResult?.status === 'picker' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {cobaltResult.items.map((item, idx) => (
                    <a
                      key={`${item.url}-${idx}`}
                      href={item.url}
                      download={item.filename}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
                    >
                      Save {item.type} #{idx + 1}
                    </a>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-zinc-500">
                For live streams, open the Live 9:16 tab with an .m3u8 HLS link.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(segmentsToSrt(activeSegments), `${safeSlug}.srt`)
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] transition-colors"
            >
              <Subtitles className="h-3.5 w-3.5" />
              Download SRT
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  segmentsToVtt(activeSegments),
                  `${safeSlug}.vtt`,
                  'text/vtt;charset=utf-8'
                )
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] transition-colors"
            >
              <Subtitles className="h-3.5 w-3.5" />
              Download VTT
            </button>

            {activeDub ? (
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    activeDub.audioUrl,
                    `${safeSlug}_${activeDub.targetLanguageCode}.wav`
                  )
                }
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] transition-colors"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Dub WAV
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    JSON.stringify(
                      {
                        project: project.title,
                        sourceUrl: project.sourceUrl,
                        clip: {
                          title: clip.title,
                          startTime: clip.startTime,
                          endTime: clip.endTime,
                          peakScore: clip.peakScore,
                          focalX,
                          layoutMode,
                          autoZoom,
                          hookBanner,
                        },
                        captionStyle: {
                          id: captionStyle.id,
                          name: captionStyle.name,
                          position: captionPosition,
                        },
                        transcript: activeSegments,
                      },
                      null,
                      2
                    ),
                    `${safeSlug}_clip_plan.json`,
                    'application/json'
                  )
                }
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Clip JSON
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
