import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { SubtitleRegion, SubtitleStreamInfo } from '../types';
import { formatTime, triggerDownload } from '../utils/media';
import { parseApiJson } from '../utils/api';

interface CaptionRemoverStudioProps {
  onSendToClipStudio?: (file: File) => void;
}

interface ProbeResult {
  width: number;
  height: number;
  duration: number;
  videoCodec: string;
  subtitleStreams: SubtitleStreamInfo[];
}

const REGION_PRESETS: Array<{ label: string; region: Omit<SubtitleRegion, 'id'> }> = [
  {
    label: 'Bottom Center',
    region: { x: 10, y: 76, width: 80, height: 16, label: 'Bottom Center' },
  },
  {
    label: 'Lower Third',
    region: { x: 8, y: 68, width: 84, height: 22, label: 'Lower Third' },
  },
  {
    label: 'Top Bar',
    region: { x: 10, y: 6, width: 80, height: 14, label: 'Top Bar' },
  },
];

export const CaptionRemoverStudio: React.FC<CaptionRemoverStudioProps> = ({
  onSendToClipStudio,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [probeInfo, setProbeInfo] = useState<ProbeResult | null>(null);
  const [isProbing, setIsProbing] = useState(false);

  const [mode, setMode] = useState<'soft' | 'hard'>('hard');
  const [quality, setQuality] = useState<'lossless' | 'balanced'>('lossless');
  const [regions, setRegions] = useState<SubtitleRegion[]>([
    { id: 'r1', x: 10, y: 76, width: 80, height: 16, label: 'Bottom Captions' },
  ]);
  const [selectedRegionId, setSelectedRegionId] = useState<string>('r1');

  const [isDetecting, setIsDetecting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [cleanedUrl, setCleanedUrl] = useState<string | null>(null);
  const [cleanedBlob, setCleanedBlob] = useState<Blob | null>(null);
  const [cleanedExt, setCleanedExt] = useState<string>('mp4');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    id: string;
    type: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: SubtitleRegion;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (cleanedUrl) URL.revokeObjectURL(cleanedUrl);
    };
  }, [previewUrl, cleanedUrl]);

  const handleFileChange = async (picked: File | null) => {
    if (!picked) return;
    if (picked.size > 155 * 1024 * 1024) {
      setError('Please upload a video under 155 MB.');
      return;
    }

    setError(null);
    setStatusMsg(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (cleanedUrl) URL.revokeObjectURL(cleanedUrl);
    setCleanedUrl(null);
    setCleanedBlob(null);
    setFile(picked);
    const nextUrl = URL.createObjectURL(picked);
    setPreviewUrl(nextUrl);

    setIsProbing(true);
    setProbeInfo(null);
    if (picked.size > 30 * 1024 * 1024) {
      setIsProbing(false);
      setProbeInfo(null);
      setMode('hard');
      setStatusMsg(
        'Note: Video 30 MB se bada hai — Cloud upload limit ke karan server processing fail ho sakti hai. Best result ke liye 30 MB se chhota clip upload karein.'
      );
      return;
    }

    try {
      const ext = picked.name.split('.').pop()?.toLowerCase() || 'mp4';
      const res = await fetch(`/api/probe-subtitles?ext=${encodeURIComponent(ext)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: picked,
      });
      const data = await parseApiJson<any>(res, 'Could not inspect video streams.');
      if (!res.ok) throw new Error(data.error || 'Could not inspect video streams.');
      setProbeInfo(data as ProbeResult);
      if (data.subtitleStreams?.length > 0) {
        setMode('soft');
        setStatusMsg(
          `Found ${data.subtitleStreams.length} embedded subtitle track(s) — use Lossless Stream Copy for 0% quality loss.`
        );
      } else {
        setMode('hard');
        setStatusMsg(
          'No embedded subtitle tracks found. Position the box over burned-in captions or click AI Auto-Detect.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to probe uploaded video.');
    } finally {
      setIsProbing(false);
    }
  };

  const handleAiDetectBox = async () => {
    const vid = videoRef.current;
    if (!vid || !previewUrl) return;
    setError(null);
    setIsDetecting(true);
    try {
      const canvas = document.createElement('canvas');
      const scale = vid.videoWidth > 0 ? Math.min(1, 640 / vid.videoWidth) : 1;
      canvas.width = Math.max(160, Math.round((vid.videoWidth || 640) * scale));
      canvas.height = Math.max(90, Math.round((vid.videoHeight || 360) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const imageBase64 = dataUrl.split(',')[1];

      const res = await fetch('/api/detect-caption-box', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg' }),
      });
      const data = await parseApiJson<any>(res, 'Auto-detection failed.');
      if (!res.ok) throw new Error(data.error || 'Auto-detection failed.');
      const nextRegion: SubtitleRegion = data.region;
      setRegions([nextRegion]);
      setSelectedRegionId(nextRegion.id);
      setStatusMsg(
        data.found
          ? 'AI detected burned-in caption region. Adjust edges if needed.'
          : 'No captions clearly visible at this timestamp — seek to a captioned frame and retry, or drag the box.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not auto-detect caption area.');
    } finally {
      setIsDetecting(false);
    }
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    region: SubtitleRegion,
    type: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedRegionId(region.id);
    dragStateRef.current = {
      id: region.id,
      type,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...region },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    const container = overlayRef.current;
    if (!drag || !container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;

    setRegions((prev) =>
      prev.map((r) => {
        if (r.id !== drag.id) return r;
        if (drag.type === 'move') {
          const x = Math.max(1, Math.min(99 - drag.orig.width, drag.orig.x + dxPct));
          const y = Math.max(1, Math.min(99 - drag.orig.height, drag.orig.y + dyPct));
          return { ...r, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
        }
        const width = Math.max(8, Math.min(99 - drag.orig.x, drag.orig.width + dxPct));
        const height = Math.max(5, Math.min(99 - drag.orig.y, drag.orig.height + dyPct));
        return {
          ...r,
          width: Math.round(width * 10) / 10,
          height: Math.round(height * 10) / 10,
        };
      })
    );
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  const handleRemoveCaptions = async () => {
    if (!file) return;
    setError(null);
    setStatusMsg(
      mode === 'soft'
        ? 'Stripping embedded subtitle tracks with 100% lossless stream copy...'
        : `Removing burned-in captions (${quality === 'lossless' ? 'CRF 15 visually lossless' : 'CRF 18 balanced'} + original audio copy)...`
    );
    setIsProcessing(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
      const params = new URLSearchParams({
        mode,
        quality,
        ext,
        regions: JSON.stringify(regions),
      });

      const res = await fetch(`/api/remove-captions?${params.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });

      if (!res.ok) {
        let msg = 'Caption removal failed.';
        try {
          const errJson = await parseApiJson<{ error?: string }>(res, msg);
          if (errJson?.error) msg = errJson.error;
        } catch (parseErr) {
          if (parseErr instanceof Error) msg = parseErr.message;
        }
        throw new Error(msg);
      }

      const outExt = res.headers.get('X-Output-Ext') || 'mp4';
      const blob = await res.blob();
      if (cleanedUrl) URL.revokeObjectURL(cleanedUrl);
      const url = URL.createObjectURL(blob);
      setCleanedBlob(blob);
      setCleanedExt(outExt);
      setCleanedUrl(url);

      const baseName = file.name.replace(/\.[^.]+$/, '');
      triggerDownload(url, `${baseName}_clean.${outExt}`);
      setStatusMsg(
        mode === 'soft'
          ? 'Done — all subtitle tracks removed with 0% quality loss (exact stream copy).'
          : 'Done — burned-in captions removed with high-quality video & untouched original audio.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process this video.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAddRegion = () => {
    if (regions.length >= 4) return;
    const id = `r-${Date.now()}`;
    setRegions((prev) => [
      ...prev,
      { id, x: 14, y: 10, width: 72, height: 14, label: `Region ${prev.length + 1}` },
    ]);
    setSelectedRegionId(id);
  };

  const handleDeleteRegion = (id: string) => {
    setRegions((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
      />

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Video Caption Remover
          </h1>
          <p className="text-sm text-zinc-400">
            Remove embedded subtitle tracks with <span className="text-zinc-200">0% quality loss</span> (stream copy), or erase burned-in captions cleanly with FFmpeg interpolation and untouched original audio.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#FF5733] px-4 text-sm font-semibold text-white hover:bg-[#FF6B4A] transition-colors whitespace-nowrap"
        >
          <Upload className="h-4 w-4" />
          {file ? 'Upload Another Video' : 'Upload Video'}
        </button>
      </div>

      {!file ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex min-h-[300px] w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/20 bg-[#111114] px-6 text-center transition-colors hover:border-[#FF5733]/70 hover:bg-[#151519]"
        >
          <Eraser className="h-9 w-9 text-[#FF5733]" />
          <p className="font-display text-lg font-semibold text-white">
            Upload a video to strip captions cleanly
          </p>
          <p className="max-w-md text-xs text-zinc-400">
            Supports MP4, MOV, MKV, and WebM (up to 155 MB). Soft subtitle tracks are stripped losslessly; burned-in text is removed with AI box detection and FFmpeg delogo interpolation.
          </p>
        </button>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.95fr]">
          {/* Left: Video Canvas with Draggable Caption Boxes */}
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span className="truncate font-medium text-zinc-200">{file.name}</span>
                {probeInfo && (
                  <span className="font-mono-num text-zinc-500">
                    {probeInfo.width}×{probeInfo.height} · {probeInfo.videoCodec.toUpperCase()} ·{' '}
                    {formatTime(probeInfo.duration)}
                  </span>
                )}
              </div>

              <div
                ref={overlayRef}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/15 bg-black select-none"
              >
                {previewUrl && (
                  <video
                    ref={videoRef}
                    src={previewUrl}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                  />
                )}

                {mode === 'hard' &&
                  regions.map((r) => {
                    const isSel = r.id === selectedRegionId;
                    return (
                      <div
                        key={r.id}
                        onPointerDown={(e) => handlePointerDown(e, r, 'move')}
                        style={{
                          left: `${r.x}%`,
                          top: `${r.y}%`,
                          width: `${r.width}%`,
                          height: `${r.height}%`,
                        }}
                        className={`absolute cursor-move rounded border-2 transition-colors ${
                          isSel
                            ? 'border-[#FF5733] bg-[#FF5733]/20'
                            : 'border-white/70 bg-white/10'
                        }`}
                      >
                        <span className="pointer-events-none absolute -top-5 left-0 rounded bg-[#FF5733] px-1.5 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
                          {r.label || 'Caption Box'}
                        </span>
                        {/* Bottom-right resize handle */}
                        <div
                          onPointerDown={(e) => handlePointerDown(e, r, 'resize')}
                          className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#FF5733]"
                          title="Drag to resize caption box"
                        />
                      </div>
                    );
                  })}
              </div>

              {mode === 'hard' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REGION_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          const next: SubtitleRegion = {
                            ...preset.region,
                            id: `preset-${Date.now()}`,
                          };
                          setRegions([next]);
                          setSelectedRegionId(next.id);
                        }}
                        className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.1] hover:text-white transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                    {regions.length < 4 && (
                      <button
                        type="button"
                        onClick={handleAddRegion}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.1] hover:text-white transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                        Add Box
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isDetecting}
                    onClick={handleAiDetectBox}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#FF5733]/50 bg-[#FF5733]/12 px-3 py-1 text-xs font-medium text-[#FF8A65] hover:bg-[#FF5733]/20 disabled:opacity-50 transition-colors"
                  >
                    {isDetecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    AI Auto-Detect Caption Box
                  </button>
                </div>
              )}
            </div>

            {/* Cleaned Result Video Preview */}
            {cleanedUrl && (
              <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-[#111114] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                    <Check className="h-4 w-4" />
                    Cleaned Video Ready (.{cleanedExt})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          cleanedUrl,
                          `${file.name.replace(/\.[^.]+$/, '')}_clean.${cleanedExt}`
                        )
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    {onSendToClipStudio && cleanedBlob && (
                      <button
                        type="button"
                        onClick={() => {
                          const cleanedFile = new File(
                            [cleanedBlob],
                            `${file.name.replace(/\.[^.]+$/, '')}_clean.${cleanedExt}`,
                            { type: cleanedBlob.type || 'video/mp4' }
                          );
                          onSendToClipStudio(cleanedFile);
                        }}
                        className="h-8 rounded-md border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-white hover:bg-white/[0.12] transition-colors"
                      >
                        Open in Clip Studio →
                      </button>
                    )}
                  </div>
                </div>
                <video
                  src={cleanedUrl}
                  controls
                  playsInline
                  className="aspect-video w-full rounded-lg bg-black object-contain"
                />
              </div>
            )}
          </div>

          {/* Right: Controls Panel */}
          <div className="space-y-5 rounded-xl border border-white/10 bg-[#111114] p-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-300">Removal Method</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setMode('soft')}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    mode === 'soft'
                      ? 'border-[#FF5733] bg-[#FF5733]/12 text-white'
                      : 'border-white/10 bg-[#09090B] text-zinc-400 hover:text-white'
                  }`}
                >
                  <p className="text-xs font-semibold">Soft Subtitles</p>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    0% quality loss · stream copy
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('hard')}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    mode === 'hard'
                      ? 'border-[#FF5733] bg-[#FF5733]/12 text-white'
                      : 'border-white/10 bg-[#09090B] text-zinc-400 hover:text-white'
                  }`}
                >
                  <p className="text-xs font-semibold">Burned-In Text</p>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    FFmpeg delogo · CRF 15
                  </p>
                </button>
              </div>
            </div>

            {/* Stream Probe Results */}
            <div className="space-y-2 rounded-lg border border-white/8 bg-[#09090B] p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-zinc-300">Detected Subtitle Tracks</span>
                {isProbing && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5733]" />}
              </div>
              {probeInfo?.subtitleStreams.length ? (
                <div className="space-y-1">
                  {probeInfo.subtitleStreams.map((sub) => (
                    <div
                      key={sub.index}
                      className="flex items-center justify-between text-zinc-400"
                    >
                      <span>
                        Track #{sub.index} · {sub.codec.toUpperCase()}
                      </span>
                      <span className="text-zinc-500">
                        {sub.language || sub.title || 'embedded'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-zinc-500">
                  {isProbing
                    ? 'Inspecting video streams...'
                    : 'No separate soft subtitle tracks found. If captions appear inside the video pixels, use Burned-In Text mode.'}
                </p>
              )}
            </div>

            {mode === 'hard' && (
              <>
                {/* Quality Selector */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">Output Quality</p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/10 bg-[#09090B] p-1">
                    <button
                      type="button"
                      onClick={() => setQuality('lossless')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        quality === 'lossless'
                          ? 'bg-zinc-200 text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Visually Lossless (CRF 15)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuality('balanced')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        quality === 'balanced'
                          ? 'bg-zinc-200 text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Balanced (CRF 18)
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Audio stream is copied bit-for-bit untouched (`-c:a copy`).
                  </p>
                </div>

                {/* Selected Boxes List */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Caption Removal Regions ({regions.length}/4)
                  </p>
                  <div className="space-y-1.5">
                    {regions.map((r) => (
                      <div
                        key={r.id}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                          r.id === selectedRegionId
                            ? 'border-[#FF5733] bg-[#FF5733]/10 text-white'
                            : 'border-white/8 bg-[#09090B] text-zinc-400'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedRegionId(r.id)}
                          className="text-left"
                        >
                          <p className="font-medium">{r.label || 'Caption Box'}</p>
                          <p className="font-mono-num text-[10px] opacity-75">
                            x:{r.x}% y:{r.y}% · {r.width}%×{r.height}%
                          </p>
                        </button>
                        {regions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRegion(r.id)}
                            aria-label="Delete region"
                            className="p-1 text-zinc-500 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              type="button"
              disabled={isProcessing || isProbing}
              onClick={handleRemoveCaptions}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-4 text-sm font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-50 transition-colors"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Removing Captions...
                </>
              ) : (
                <>
                  <Eraser className="h-4 w-4" />
                  {mode === 'soft'
                    ? 'Strip Subtitles (0% Quality Loss)'
                    : 'Remove Burned-In Captions'}
                </>
              )}
            </button>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </p>
            )}

            {statusMsg && !error && (
              <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {statusMsg}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
