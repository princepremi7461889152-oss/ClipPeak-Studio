import React, { useRef } from 'react';
import { ClipCandidate } from '../types';
import { formatTime } from '../utils/media';

interface EngagementTimelineProps {
  curve: number[];
  duration: number;
  clips: ClipCandidate[];
  selectedClipId: string;
  currentTime: number;
  onSelectClip: (clip: ClipCandidate) => void;
  onSeek: (time: number) => void;
  onTrimClip?: (clipId: string, startTime: number, endTime: number) => void;
}

export const EngagementTimeline: React.FC<EngagementTimelineProps> = React.memo(({
  curve,
  duration,
  clips,
  selectedClipId,
  currentTime,
  onSelectClip,
  onSeek,
  onTrimClip,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{ clipId: string; edge: 'start' | 'end' } | null>(null);

  const safeDuration = Math.max(1, duration);
  const w = 1000;
  const h = 112;
  const padTop = 18;
  const padBottom = 18;
  const plotH = h - padTop - padBottom;

  const points = curve.map((val, idx) => {
    const x = (idx / Math.max(1, curve.length - 1)) * w;
    const y = padTop + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;
    return { x, y, val };
  });

  const linePath = points
    .map((pt, idx) => {
      if (idx === 0) return `M ${pt.x} ${pt.y}`;
      const prev = points[idx - 1];
      const cx = (prev.x + pt.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
    })
    .join(' ');

  const areaPath = `${linePath} L ${w} ${h - padBottom} L 0 ${h - padBottom} Z`;
  const playheadPct = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  const timeFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return frac * safeDuration;
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingRef.current) return;
    onSeek(timeFromClientX(e.clientX));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(safeDuration, currentTime + step));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(safeDuration);
    }
  };

  const beginTrimDrag = (
    e: React.PointerEvent<HTMLSpanElement>,
    clip: ClipCandidate,
    edge: 'start' | 'end'
  ) => {
    if (!onTrimClip) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = { clipId: clip.id, edge };
  };

  const moveTrimDrag = (
    e: React.PointerEvent<HTMLSpanElement>,
    clip: ClipCandidate
  ) => {
    if (!onTrimClip || !draggingRef.current) return;
    e.stopPropagation();
    const t = Math.round(timeFromClientX(e.clientX));
    const minLen = 5;
    if (draggingRef.current.edge === 'start') {
      const nextStart = Math.max(0, Math.min(clip.endTime - minLen, t));
      onTrimClip(clip.id, nextStart, clip.endTime);
    } else {
      const nextEnd = Math.min(safeDuration, Math.max(clip.startTime + minLen, t));
      onTrimClip(clip.id, clip.startTime, nextEnd);
    }
  };

  const endTrimDrag = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = null;
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <span>Engagement hike curve — click a peak or drag edges to trim</span>
        <span className="font-mono-num text-zinc-300">
          {formatTime(currentTime)} / {formatTime(safeDuration)}
        </span>
      </div>

      <div
        ref={trackRef}
        onClick={handleTrackClick}
        onKeyDown={handleKeyDown}
        className="relative h-28 w-full cursor-pointer select-none overflow-hidden rounded-lg border border-white/10 bg-[#111114] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5733]"
        role="slider"
        aria-label="Video engagement timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={0}
      >
        {clips.map((clip) => {
          const left = (clip.startTime / safeDuration) * 100;
          const width = Math.max(2, ((clip.endTime - clip.startTime) / safeDuration) * 100);
          const isSelected = clip.id === selectedClipId;
          return (
            <div
              key={clip.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelectClip(clip);
              }}
              style={{ left: `${left}%`, width: `${width}%` }}
              title={`${clip.title} (${formatTime(clip.startTime)}–${formatTime(clip.endTime)})`}
              className={`absolute top-0 bottom-0 z-10 border-x transition-colors ${
                isSelected
                  ? 'border-[#FF5733] bg-[#FF5733]/18'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.09]'
              }`}
            >
              <span
                className={`pointer-events-none absolute top-1.5 left-2 font-mono-num text-[10px] font-medium whitespace-nowrap ${
                  isSelected ? 'text-[#FF8A65]' : 'text-zinc-400'
                }`}
              >
                {clip.peakScore}%
              </span>

              {isSelected && onTrimClip && (
                <>
                  <span
                    role="presentation"
                    title="Drag to trim clip start"
                    onPointerDown={(e) => beginTrimDrag(e, clip, 'start')}
                    onPointerMove={(e) => moveTrimDrag(e, clip)}
                    onPointerUp={endTrimDrag}
                    onPointerCancel={endTrimDrag}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-0 bottom-0 -left-1.5 z-30 flex w-3 cursor-ew-resize touch-none items-center justify-center bg-[#FF5733]/85 hover:bg-[#FF6B4A]"
                  >
                    <span className="h-5 w-[2px] rounded-full bg-white/90" />
                  </span>
                  <span
                    role="presentation"
                    title="Drag to trim clip end"
                    onPointerDown={(e) => beginTrimDrag(e, clip, 'end')}
                    onPointerMove={(e) => moveTrimDrag(e, clip)}
                    onPointerUp={endTrimDrag}
                    onPointerCancel={endTrimDrag}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-0 bottom-0 -right-1.5 z-30 flex w-3 cursor-ew-resize touch-none items-center justify-center bg-[#FF5733]/85 hover:bg-[#FF6B4A]"
                  >
                    <span className="h-5 w-[2px] rounded-full bg-white/90" />
                  </span>
                </>
              )}
            </div>
          );
        })}

        <svg
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id="hikeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF5733" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FF5733" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            x1="0"
            y1={padTop + plotH * 0.5}
            x2={w}
            y2={padTop + plotH * 0.5}
            stroke="rgba(255,255,255,0.06)"
            strokeDasharray="4 6"
          />
          <path d={areaPath} fill="url(#hikeFill)" />
          <path d={linePath} fill="none" stroke="#FF5733" strokeWidth="2.2" />
        </svg>

        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] bg-white"
          style={{ left: `${playheadPct}%` }}
        >
          <div className="absolute -top-0.5 -left-[4px] h-2.5 w-2.5 rounded-full bg-white" />
        </div>
      </div>

      <div className="flex justify-between font-mono-num text-[11px] text-zinc-500">
        <span>00:00</span>
        <span>{formatTime(safeDuration * 0.25)}</span>
        <span>{formatTime(safeDuration * 0.5)}</span>
        <span>{formatTime(safeDuration * 0.75)}</span>
        <span>{formatTime(safeDuration)}</span>
      </div>
    </div>
  );
});
