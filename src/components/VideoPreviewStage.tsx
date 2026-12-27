import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
  MoveHorizontal,
  ExternalLink,
} from 'lucide-react';
import {
  BrandKit,
  CaptionStyle,
  ClipCandidate,
  DubTrack,
  FaceKeyframe,
  LayoutMode,
  SafeZoneMode,
  TranscriptSegment,
  VideoProject,
} from '../types';
import {
  countFillerWordsInSegments,
  detectRtlText,
  formatTime,
  interpolateFaceFrame,
  stripFillerWords,
  trackSpeakerFocalCurve,
} from '../utils/media';
import { shareVideoLink } from '../utils/cobalt';
import { matchKeywordEmoji } from '../utils/emojiPopups';
import { CaptionOverlay } from './CaptionRenderer';

interface VideoPreviewStageProps {
  project: VideoProject;
  clip: ClipCandidate;
  captionStyle: CaptionStyle;
  focalX: number;
  onFocalXChange: (x: number) => void;
  currentTime: number;
  onTimeUpdate: (t: number) => void;
  activeDub: DubTrack | null;
  useDubAudio: boolean;
  onToggleDubAudio: (val: boolean) => void;
  activeSegments: TranscriptSegment[];
  originalSegments: TranscriptSegment[];
  dualCaptions: boolean;
  onToggleDualCaptions: (val: boolean) => void;
  captionPosition: 'bottom' | 'center' | 'top';
  onCaptionPositionChange: (pos: 'bottom' | 'center' | 'top') => void;
  showSourceMonitor: boolean;
  onToggleSourceMonitor: () => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  safeZone: SafeZoneMode;
  onSafeZoneChange: (sz: SafeZoneMode) => void;
  autoZoom: boolean;
  onToggleAutoZoom: (val: boolean) => void;
  hookBanner: string;
  onHookBannerChange: (text: string) => void;
  originalVolume: number;
  onOriginalVolumeChange: (val: number) => void;
  dubVolume: number;
  onDubVolumeChange: (val: number) => void;
  brandKit: BrandKit;
  faceCurve?: FaceKeyframe[];
  onFaceCurveChange: (clipId: string, curve: FaceKeyframe[] | undefined) => void;
  skipSilence: boolean;
  onToggleSkipSilence: (val: boolean) => void;
  removeFillers: boolean;
  onToggleRemoveFillers: (val: boolean) => void;
  emojiPopups: boolean;
  onToggleEmojiPopups: (val: boolean) => void;
  autoSplitDual: boolean;
  onToggleAutoSplitDual: (val: boolean) => void;
  captionsEnabled: boolean;
  onToggleCaptionsEnabled: (val: boolean) => void;
  onOpenExport: () => void;
}

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({
  project,
  clip,
  captionStyle,
  focalX,
  onFocalXChange,
  currentTime,
  onTimeUpdate,
  activeDub,
  useDubAudio,
  onToggleDubAudio,
  activeSegments,
  originalSegments,
  dualCaptions,
  onToggleDualCaptions,
  captionPosition,
  onCaptionPositionChange,
  showSourceMonitor,
  onToggleSourceMonitor,
  layoutMode,
  onLayoutModeChange,
  safeZone,
  onSafeZoneChange,
  autoZoom,
  onToggleAutoZoom,
  hookBanner,
  onHookBannerChange,
  originalVolume,
  onOriginalVolumeChange,
  dubVolume,
  onDubVolumeChange,
  brandKit,
  faceCurve,
  onFaceCurveChange,
  skipSilence,
  onToggleSkipSilence,
  removeFillers,
  onToggleRemoveFillers,
  emojiPopups,
  onToggleEmojiPopups,
  autoSplitDual,
  onToggleAutoSplitDual,
  captionsEnabled,
  onToggleCaptionsEnabled,
  onOpenExport,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isTrackingFaces, setIsTrackingFaces] = useState(false);
  const [trackProgress, setTrackProgress] = useState(0);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const splitAltVideoRef = useRef<HTMLVideoElement | null>(null);
  const sourceYtRef = useRef<HTMLIFrameElement | null>(null);
  const previewYtRef = useRef<HTMLIFrameElement | null>(null);
  const splitAltYtRef = useRef<HTMLIFrameElement | null>(null);
  const dubAudioRef = useRef<HTMLAudioElement | null>(null);

  const currentTimeRef = useRef(currentTime);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const clipBoundsRef = useRef({ start: clip.startTime, end: clip.endTime });
  const useDubAudioRef = useRef(useDubAudio);
  const autoTrackedClipsRef = useRef<Set<string>>(new Set());
  const lastUiSyncRef = useRef<number>(0);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);
  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
  }, [onTimeUpdate]);
  useEffect(() => {
    clipBoundsRef.current = { start: clip.startTime, end: clip.endTime };
  }, [clip.startTime, clip.endTime]);
  useEffect(() => {
    useDubAudioRef.current = useDubAudio;
  }, [useDubAudio]);

  const playableVideoUrl =
    project.localVideoUrl || (project.isDirectVideo ? project.sourceUrl : undefined);
  const isYoutubeClip = Boolean(!playableVideoUrl && project.youtubeId);
  const clipStartSec = Math.max(0, Math.floor(clip.startTime));
  const clipEndSec = Math.max(clipStartSec + 1, Math.ceil(clip.endTime));
  const ytOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const clipDuration = Math.max(1, clip.endTime - clip.startTime);
  const relativeTime = Math.max(0, Math.min(clipDuration, currentTime - clip.startTime));
  const punchZoom = autoZoom && isPlaying && Math.floor(relativeTime / 3.5) % 2 === 1 ? 1.12 : 1;

  const sendYtCommand = (
    iframe: HTMLIFrameElement | null,
    func: string,
    args: unknown[] = []
  ) => {
    try {
      iframe?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {
      // Ignore cross-origin frame post errors before load
    }
  };

  const buildYoutubeEmbedUrl = (muted: boolean, showControls: boolean) => {
    if (!project.youtubeId) return '';
    const params = new URLSearchParams({
      start: String(clipStartSec),
      end: String(clipEndSec),
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      enablejsapi: '1',
      controls: showControls ? '1' : '0',
      mute: muted ? '1' : '0',
    });
    if (ytOrigin) params.set('origin', ytOrigin);
    return `https://www.youtube.com/embed/${project.youtubeId}?${params.toString()}`;
  };

  const timestampedOriginalUrl = useMemo(() => {
    if (!project.sourceUrl) return undefined;
    if (project.youtubeId) {
      const sep = project.sourceUrl.includes('?') ? '&' : '?';
      return `${project.sourceUrl}${sep}t=${clipStartSec}s`;
    }
    return project.sourceUrl;
  }, [project.sourceUrl, project.youtubeId, clipStartSec]);

  const activeCaption = useMemo(() => {
    if (!captionsEnabled) return null;
    const seg = activeSegments.find(
      (s) => currentTime >= s.start - 0.12 && currentTime <= s.end + 0.12
    );
    if (!seg) return null;
    const dur = Math.max(0.2, seg.end - seg.start);
    const prog = Math.max(0, Math.min(1, (currentTime - seg.start) / dur));
    const displayText = removeFillers ? stripFillerWords(seg.text) : seg.text;
    if (!displayText.trim()) return null;
    const emojiMatch = emojiPopups ? matchKeywordEmoji(displayText) : null;
    return {
      text: displayText,
      progress: prog,
      key: `${seg.start}-${seg.end}`,
      emoji: emojiMatch?.emoji || null,
    };
  }, [captionsEnabled, activeSegments, currentTime, removeFillers, emojiPopups]);

  const secondaryCaption = useMemo(() => {
    if (!captionsEnabled || !dualCaptions) return null;
    const seg = originalSegments.find(
      (s) => currentTime >= s.start - 0.12 && currentTime <= s.end + 0.12
    );
    if (!seg) return null;
    const txt = removeFillers ? stripFillerWords(seg.text) : seg.text;
    if (activeCaption && txt === activeCaption.text) return null;
    return txt;
  }, [dualCaptions, originalSegments, currentTime, activeCaption, removeFillers]);

  const fillerCount = useMemo(
    () => countFillerWordsInSegments(activeSegments),
    [activeSegments]
  );

  const clipSilences = useMemo(() => {
    if (!project.silenceRegions?.length) return [];
    return project.silenceRegions.filter(
      (r) => r.end > clip.startTime && r.start < clip.endTime
    );
  }, [project.silenceRegions, clip.startTime, clip.endTime]);

  const silenceSavedSec = useMemo(
    () =>
      clipSilences.reduce(
        (sum, r) =>
          sum + Math.max(0, Math.min(clip.endTime, r.end) - Math.max(clip.startTime, r.start)),
        0
      ),
    [clipSilences, clip.startTime, clip.endTime]
  );

  const isCaptionRtl = useMemo(
    () =>
      Boolean(useDubAudio && activeDub?.rtl) ||
      Boolean(activeCaption && detectRtlText(activeCaption.text)),
    [useDubAudio, activeDub, activeCaption]
  );

  // Sync volumes dynamically
  useEffect(() => {
    if (sourceVideoRef.current) {
      sourceVideoRef.current.volume = Math.max(0, Math.min(1, useDubAudio && activeDub ? originalVolume : 1));
      sourceVideoRef.current.muted = isMuted || (useDubAudio && Boolean(activeDub) && originalVolume <= 0.01);
    }
    if (dubAudioRef.current) {
      dubAudioRef.current.volume = Math.max(0, Math.min(1, dubVolume));
      dubAudioRef.current.muted = isMuted || !useDubAudio;
    }
  }, [isMuted, useDubAudio, activeDub, originalVolume, dubVolume]);

  // Sync YouTube iframe mute/play/pause state cleanly via postMessage
  useEffect(() => {
    if (!isYoutubeClip) return;
    const shouldMutePreview = isMuted || (useDubAudio && Boolean(activeDub) && originalVolume <= 0.01);
    sendYtCommand(previewYtRef.current, shouldMutePreview ? 'mute' : 'unMute');
    if (!shouldMutePreview) {
      sendYtCommand(previewYtRef.current, 'setVolume', [
        Math.round(Math.max(0, Math.min(100, (useDubAudio && activeDub ? originalVolume : 1) * 100))),
      ]);
    }
    sendYtCommand(sourceYtRef.current, 'mute');
    sendYtCommand(splitAltYtRef.current, 'mute');
  }, [isYoutubeClip, isMuted, useDubAudio, activeDub, originalVolume]);

  useEffect(() => {
    if (!isYoutubeClip) return;
    if (isPlaying) {
      // Tell YouTube player to emit infoDelivery time/state events
      [previewYtRef.current, sourceYtRef.current, splitAltYtRef.current].forEach((f) => {
        try {
          f?.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), '*');
        } catch {
          // Ignore before iframe ready
        }
      });
      sendYtCommand(previewYtRef.current, 'playVideo');
      sendYtCommand(sourceYtRef.current, 'playVideo');
      sendYtCommand(splitAltYtRef.current, 'playVideo');
    } else {
      sendYtCommand(previewYtRef.current, 'pauseVideo');
      sendYtCommand(sourceYtRef.current, 'pauseVideo');
      sendYtCommand(splitAltYtRef.current, 'pauseVideo');
    }
  }, [isYoutubeClip, isPlaying, clip.id, layoutMode, autoSplitDual]);

  // Listen to real YouTube iframe currentTime/state so captions stay locked to the actual clip playback
  useEffect(() => {
    if (!isYoutubeClip) return;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.origin !== 'string' || !event.origin.includes('youtube.com')) return;
      if (event.source !== previewYtRef.current?.contentWindow) return;
      let payload: { event?: string; info?: { currentTime?: number; playerState?: number } } | null = null;
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (!payload || payload.event !== 'infoDelivery' || !payload.info) return;
      const { currentTime: ytTime, playerState } = payload.info;
      if (typeof ytTime === 'number' && Number.isFinite(ytTime)) {
        const { start, end } = clipBoundsRef.current;
        if (ytTime >= end - 0.15) {
          sendYtCommand(previewYtRef.current, 'seekTo', [start, true]);
          sendYtCommand(splitAltYtRef.current, 'seekTo', [start, true]);
          currentTimeRef.current = start;
          lastUiSyncRef.current = performance.now();
          onTimeUpdateRef.current(start);
        } else if (ytTime >= start - 0.5 && ytTime <= end + 0.5) {
          currentTimeRef.current = ytTime;
          const now = performance.now();
          if (now - lastUiSyncRef.current >= 120) {
            lastUiSyncRef.current = now;
            onTimeUpdateRef.current(ytTime);
          }
        }
      }
      if (playerState === 1) {
        setIsPlaying(true);
      } else if (playerState === 2) {
        setIsPlaying(false);
      } else if (playerState === 0) {
        // Re-loop clip smoothly when YouTube hits the end timestamp
        const { start } = clipBoundsRef.current;
        sendYtCommand(previewYtRef.current, 'seekTo', [start, true]);
        sendYtCommand(previewYtRef.current, 'playVideo');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isYoutubeClip]);

  useEffect(() => {
    setIsPlaying(false);
    [sourceVideoRef.current, previewVideoRef.current, splitAltVideoRef.current].forEach((v) => {
      if (v) {
        v.pause();
        v.currentTime = clip.startTime;
      }
    });
    if (dubAudioRef.current) {
      dubAudioRef.current.pause();
      dubAudioRef.current.currentTime = 0;
    }
    currentTimeRef.current = clip.startTime;
    onTimeUpdateRef.current(clip.startTime);
  }, [clip.id, project.id, clip.startTime]);

  useEffect(() => {
    const rel = Math.max(0, currentTime - clip.startTime);
    [sourceVideoRef.current, previewVideoRef.current, splitAltVideoRef.current].forEach((v) => {
      if (v && Math.abs(v.currentTime - currentTime) > 0.35) {
        v.currentTime = currentTime;
      }
    });
    if (dubAudioRef.current && activeDub && useDubAudio) {
      const target = Math.min(dubAudioRef.current.duration || rel, rel);
      if (Number.isFinite(target) && Math.abs(dubAudioRef.current.currentTime - target) > 0.45) {
        dubAudioRef.current.currentTime = target;
      }
    }
  }, [currentTime, clip.startTime, activeDub, useDubAudio]);

  useEffect(() => {
    if (!playableVideoUrl) return;
    [sourceVideoRef.current, previewVideoRef.current, splitAltVideoRef.current].forEach((v, idx) => {
      if (!v) return;
      if (isPlaying) {
        if (v.currentTime < clip.startTime || v.currentTime >= clip.endTime) {
          v.currentTime = clip.startTime;
        }
        v.play().catch(() => {
          if (idx === 0) setIsPlaying(false);
        });
      } else {
        v.pause();
      }
    });
  }, [isPlaying, playableVideoUrl, clip.startTime, clip.endTime, layoutMode, autoSplitDual]);

  useEffect(() => {
    const aud = dubAudioRef.current;
    if (!aud || !activeDub) return;
    if (isPlaying && useDubAudio) {
      const rel = Math.max(0, currentTimeRef.current - clipBoundsRef.current.start);
      if (aud.duration && Number.isFinite(aud.duration) && rel < aud.duration) {
        if (Math.abs(aud.currentTime - rel) > 0.45) aud.currentTime = rel;
      }
      aud.play().catch(() => {});
    } else {
      aud.pause();
    }
  }, [isPlaying, useDubAudio, activeDub]);

  useEffect(() => {
    // Only run local fallback clock for static image previews without playable video or YouTube iframe
    if (playableVideoUrl || isYoutubeClip || !isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.15, (now - lastTs) / 1000);
      lastTs = now;
      const { start, end } = clipBoundsRef.current;
      let next = currentTimeRef.current + dt;
      if (next >= end) {
        next = start;
        if (dubAudioRef.current && useDubAudioRef.current) {
          dubAudioRef.current.currentTime = 0;
        }
      }
      currentTimeRef.current = next;
      if (now - lastUiSyncRef.current >= 120) {
        lastUiSyncRef.current = now;
        onTimeUpdateRef.current(next);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playableVideoUrl, isYoutubeClip, isPlaying]);

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const vid = e.currentTarget;

    // Auto-skip silent regions during preview (when using original audio)
    if (skipSilence && clipSilences.length > 0 && !(useDubAudio && activeDub)) {
      const hit = clipSilences.find(
        (r) => vid.currentTime >= r.start && vid.currentTime < r.end - 0.08
      );
      if (hit) {
        const jumpTo = Math.min(clip.endTime, hit.end);
        vid.currentTime = jumpTo;
        if (previewVideoRef.current && previewVideoRef.current !== vid) {
          previewVideoRef.current.currentTime = jumpTo;
        }
        if (splitAltVideoRef.current && splitAltVideoRef.current !== vid) {
          splitAltVideoRef.current.currentTime = jumpTo;
        }
        currentTimeRef.current = jumpTo;
        lastUiSyncRef.current = performance.now();
        onTimeUpdate(jumpTo);
        return;
      }
    }

    if (vid.currentTime >= clip.endTime) {
      vid.currentTime = clip.startTime;
      if (previewVideoRef.current) previewVideoRef.current.currentTime = clip.startTime;
      if (splitAltVideoRef.current) splitAltVideoRef.current.currentTime = clip.startTime;
      if (dubAudioRef.current && useDubAudio) dubAudioRef.current.currentTime = 0;
    }
    currentTimeRef.current = vid.currentTime;
    const now = performance.now();
    if (now - lastUiSyncRef.current >= 120) {
      lastUiSyncRef.current = now;
      onTimeUpdate(vid.currentTime);
    }
  };

  const handleRunFaceTracking = async () => {
    if (!playableVideoUrl) return;
    if (faceCurve?.length) {
      onFaceCurveChange(clip.id, undefined);
      return;
    }
    setTrackError(null);
    setIsTrackingFaces(true);
    setTrackProgress(0);
    try {
      const curve = await trackSpeakerFocalCurve(
        playableVideoUrl,
        clip.startTime,
        clip.endTime,
        0.85,
        setTrackProgress
      );
      onFaceCurveChange(clip.id, curve);
    } catch (err) {
      setTrackError(
        err instanceof Error ? err.message : 'Auto face-tracking unavailable for this source.'
      );
    } finally {
      setIsTrackingFaces(false);
    }
  };

  const handleRestart = () => {
    currentTimeRef.current = clip.startTime;
    onTimeUpdate(clip.startTime);
    [sourceVideoRef.current, previewVideoRef.current, splitAltVideoRef.current].forEach((v) => {
      if (v) v.currentTime = clip.startTime;
    });
    if (isYoutubeClip) {
      sendYtCommand(previewYtRef.current, 'seekTo', [clipStartSec, true]);
      sendYtCommand(sourceYtRef.current, 'seekTo', [clipStartSec, true]);
      sendYtCommand(splitAltYtRef.current, 'seekTo', [clipStartSec, true]);
    }
    if (dubAudioRef.current) dubAudioRef.current.currentTime = 0;
  };

  const captionPosClass =
    captionPosition === 'top'
      ? 'top-[15%]'
      : captionPosition === 'center'
        ? 'top-1/2 -translate-y-1/2'
        : 'bottom-[16%]';

  // Silently run dual-speaker/face scan once per uploaded clip when Auto-Split is on (deferred to avoid UI lag)
  useEffect(() => {
    if (!playableVideoUrl || !autoSplitDual || faceCurve?.length || isTrackingFaces) return;
    if (autoTrackedClipsRef.current.has(clip.id)) return;
    autoTrackedClipsRef.current.add(clip.id);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setIsTrackingFaces(true);
      setTrackProgress(0);
      trackSpeakerFocalCurve(playableVideoUrl, clip.startTime, clip.endTime, 1.5, (p) => {
        if (!cancelled) setTrackProgress(p);
      })
        .then((curve) => {
          if (!cancelled && curve.length > 0) {
            onFaceCurveChange(clip.id, curve);
          }
        })
        .catch(() => {
          // Silent fallback if browser blocks offscreen frame read
        })
        .finally(() => {
          if (!cancelled) setIsTrackingFaces(false);
        });
    }, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [playableVideoUrl, autoSplitDual, clip.id, clip.startTime, clip.endTime]);

  const effectiveFace = useMemo(
    () => interpolateFaceFrame(faceCurve, currentTime, focalX),
    [faceCurve, currentTime, focalX]
  );
  const effectiveFocalX = effectiveFace.focalX;
  const isDualSplitActive =
    layoutMode === 'split' || (autoSplitDual && effectiveFace.speakerCount >= 2);
  const hasDualSpeakersInCurve = Boolean(faceCurve?.some((p) => (p.speakerCount ?? 1) >= 2));
  const panOffsetPct = (effectiveFocalX - 50) * 0.45;
  const splitTopFocalX =
    effectiveFace.speakerCount >= 2 ? effectiveFace.leftX : effectiveFocalX;
  const splitBotFocalX =
    effectiveFace.speakerCount >= 2
      ? effectiveFace.rightX
      : effectiveFocalX > 50
        ? 22
        : 78;
  // Exact 16:9 -> 9:16 crop geometry for YouTube iframe embeds (no black bars!)
  const clampedYtFocalX = Math.max(15.85, Math.min(84.15, effectiveFocalX));
  const clampedSplitTopYtX = Math.max(15.85, Math.min(84.15, splitTopFocalX));
  const clampedSplitBotYtX = Math.max(15.85, Math.min(84.15, splitBotFocalX));
  const ytCropWidthPct = 316.05; // (16/9) / (9/16) * 100
  const ytCropLeftCss = `calc(50% - ${(clampedYtFocalX / 100) * ytCropWidthPct}%)`;
  const ytAltCropWidthPct = 158.03; // half-height split cell (9:8 ratio)
  const ytSplitTopLeftCss = `calc(50% - ${(clampedSplitTopYtX / 100) * ytAltCropWidthPct}%)`;
  const ytSplitBotLeftCss = `calc(50% - ${(clampedSplitBotYtX / 100) * ytAltCropWidthPct}%)`;
  const styledWithPos = { ...captionStyle, position: captionPosition };
  const canDualCaption = originalSegments.length > 0 && activeSegments !== originalSegments;
  const hookAccentColor = brandKit.enabled ? brandKit.accentColor || '#FF5733' : '#FF5733';

  return (
    <div className="space-y-4">
      {activeDub?.audioUrl && (
        <audio ref={dubAudioRef} src={activeDub.audioUrl} preload="auto" />
      )}

      {/* Top Stage Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
          <span className="font-medium text-zinc-200">{clip.title}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">
            {formatTime(clip.startTime)}–{formatTime(clip.endTime)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{clipDuration}s</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Layout Mode */}
          <div className="flex items-center gap-0.5 rounded-md bg-white/[0.05] p-0.5">
            {([
              { id: 'crop', label: 'Crop' },
              { id: 'blur', label: 'Blur' },
              { id: 'split', label: 'Split' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onLayoutModeChange(m.id)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  layoutMode === m.id ? 'bg-[#FF5733] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Captions ON/OFF toggle */}
          <button
            type="button"
            onClick={() => onToggleCaptionsEnabled(!captionsEnabled)}
            title="Show or hide captions in preview and export"
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              captionsEnabled
                ? 'border-[#FF5733] bg-[#FF5733]/15 text-[#FF8A65]'
                : 'border-white/15 bg-white/[0.04] text-zinc-400 hover:text-white'
            }`}
          >
            {captionsEnabled ? 'Captions: On' : 'Captions: Off'}
          </button>

          {/* Caption Position */}
          <div
            className={`flex items-center gap-0.5 rounded-md bg-white/[0.05] p-0.5 transition-opacity ${
              captionsEnabled ? 'opacity-100' : 'opacity-45'
            }`}
          >
            {(['top', 'center', 'bottom'] as const).map((pos) => (
              <button
                key={pos}
                type="button"
                disabled={!captionsEnabled}
                onClick={() => onCaptionPositionChange(pos)}
                className={`rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors whitespace-nowrap disabled:cursor-not-allowed ${
                  captionPosition === pos
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {pos}
              </button>
            ))}
          </div>

          {/* Auto-Zoom toggle */}
          <button
            type="button"
            onClick={() => onToggleAutoZoom(!autoZoom)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              autoZoom
                ? 'border-[#FF5733] bg-[#FF5733]/15 text-[#FF8A65]'
                : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white'
            }`}
          >
            Auto-Zoom
          </button>

          {/* Auto-Split Dual Podcast Speakers toggle */}
          <button
            type="button"
            onClick={() => onToggleAutoSplitDual(!autoSplitDual)}
            title="Automatically split Top/Bottom when two faces/speakers appear in frame"
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              autoSplitDual
                ? 'border-[#FF5733] bg-[#FF5733]/15 text-[#FF8A65]'
                : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white'
            }`}
          >
            Auto-Split
          </button>

          {/* Auto Keyword Emoji Popups toggle */}
          <button
            type="button"
            onClick={() => onToggleEmojiPopups(!emojiPopups)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              emojiPopups
                ? 'border-[#FF5733] bg-[#FF5733]/15 text-[#FF8A65]'
                : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white'
            }`}
          >
            Emoji Pop
          </button>

          {/* Safe zone selector */}
          <select
            aria-label="Social safe zone overlay"
            value={safeZone}
            onChange={(e) => onSafeZoneChange(e.target.value as SafeZoneMode)}
            className="h-7 rounded-md border border-white/10 bg-[#111114] px-2 text-[11px] text-zinc-300 focus:border-[#FF5733] focus:outline-none"
          >
            <option value="off">Safe Zone: Off</option>
            <option value="reels">Reels Guide</option>
            <option value="shorts">Shorts Guide</option>
            <option value="tiktok">TikTok Guide</option>
          </select>

          <button
            type="button"
            onClick={onToggleSourceMonitor}
            className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors whitespace-nowrap"
          >
            {showSourceMonitor ? 'Focus 9:16' : 'Compare 16:9'}
          </button>
        </div>
      </div>

      {/* Monitors Stage */}
      <div
        className={`grid items-center gap-5 ${
          showSourceMonitor
            ? 'grid-cols-1 lg:grid-cols-[1fr_290px]'
            : 'grid-cols-1 justify-items-center'
        }`}
      >
        {showSourceMonitor && (
          <div className="w-full space-y-2.5">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-black">
              {playableVideoUrl ? (
                <video
                  ref={sourceVideoRef}
                  src={playableVideoUrl}
                  playsInline
                  preload="metadata"
                  onTimeUpdate={handleVideoTimeUpdate}
                  className="h-full w-full object-cover"
                />
              ) : (
                <img
                  src={
                    project.youtubeId
                      ? `https://i.ytimg.com/vi/${project.youtubeId}/hqdefault.jpg`
                      : project.thumbnailUrl
                  }
                  alt={project.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              )}

              {!isDualSplitActive && layoutMode === 'crop' && (
                <div className="pointer-events-none absolute inset-0">
                  <div
                    className="absolute top-0 bottom-0 left-0 bg-black/50 transition-[width] duration-150"
                    style={{
                      width: `${Math.max(0, Math.min(68.4, effectiveFocalX - 15.8))}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 right-0 bottom-0 bg-black/50 transition-[left] duration-150"
                    style={{
                      left: `${Math.max(31.6, Math.min(100, effectiveFocalX + 15.8))}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 border-2 border-[#FF5733] transition-[left] duration-150"
                    style={{
                      width: '31.6%',
                      left: `calc(${Math.max(15.8, Math.min(84.2, effectiveFocalX))}% - 15.8%)`,
                    }}
                  >
                    <span className="absolute top-2 left-2 rounded bg-[#FF5733] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white">
                      {faceCurve?.length ? 'AI Track' : '9:16'}
                    </span>
                  </div>
                </div>
              )}
              {isDualSplitActive && (
                <div className="pointer-events-none absolute inset-0">
                  <div
                    className="absolute top-0 bottom-0 border-2 border-[#FF5733]/90 transition-[left] duration-150"
                    style={{
                      width: '31.6%',
                      left: `calc(${Math.max(15.8, Math.min(84.2, splitTopFocalX))}% - 15.8%)`,
                    }}
                  >
                    <span className="absolute top-2 left-2 rounded bg-[#FF5733] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white">
                      Top
                    </span>
                  </div>
                  <div
                    className="absolute top-0 bottom-0 border-2 border-sky-400/90 transition-[left] duration-150"
                    style={{
                      width: '31.6%',
                      left: `calc(${Math.max(15.8, Math.min(84.2, splitBotFocalX))}% - 15.8%)`,
                    }}
                  >
                    <span className="absolute top-2 right-2 rounded bg-sky-500 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white">
                      Bottom
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
              <span>
                16:9 clip cut · {formatTime(clip.startTime)}–{formatTime(clip.endTime)}
                {project.sourceType === 'link' && !project.isDirectVideo
                  ? ' (live timestamped preview)'
                  : ''}
              </span>
              {timestampedOriginalUrl && (
                <a
                  href={timestampedOriginalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white transition-colors"
                >
                  Open at {formatTime(clip.startTime)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* 9:16 Vertical Output Phone Preview */}
        <div className="mx-auto flex w-full max-w-[290px] flex-col items-center space-y-2.5">
          <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-white/15 bg-black shadow-2xl">
            {!isDualSplitActive && layoutMode === 'blur' && (
              <>
                {project.thumbnailUrl && (
                  <img
                    src={project.thumbnailUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-55 blur-2xl"
                  />
                )}
                <div className="relative flex h-full w-full items-center justify-center">
                  {playableVideoUrl ? (
                    <video
                      ref={previewVideoRef}
                      src={playableVideoUrl}
                      muted
                      playsInline
                      onTimeUpdate={!showSourceMonitor ? handleVideoTimeUpdate : undefined}
                      style={{ transform: `scale(${punchZoom})` }}
                      className="w-full object-contain transition-transform duration-300"
                    />
                  ) : isYoutubeClip ? (
                    <div
                      style={{ transform: `scale(${punchZoom})` }}
                      className="aspect-video w-full overflow-hidden bg-black transition-transform duration-300"
                    >
                      <iframe
                        key={`prv-blur-yt-${project.youtubeId}-${clip.id}-${clipStartSec}-${clipEndSec}`}
                        ref={previewYtRef}
                        title={`${clip.title} 9:16 blur preview`}
                        src={buildYoutubeEmbedUrl(false, true)}
                        className="h-full w-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <img
                      src={project.thumbnailUrl}
                      alt={clip.title}
                      referrerPolicy="no-referrer"
                      style={{ transform: `scale(${punchZoom})` }}
                      className="w-full object-contain transition-transform duration-300"
                    />
                  )}
                </div>
              </>
            )}

            {isDualSplitActive && (
              <div className="flex h-full w-full flex-col">
                <div className="relative h-1/2 w-full overflow-hidden border-b border-white/25 bg-black">
                  {playableVideoUrl ? (
                    <video
                      ref={previewVideoRef}
                      src={playableVideoUrl}
                      muted
                      playsInline
                      onTimeUpdate={!showSourceMonitor ? handleVideoTimeUpdate : undefined}
                      style={{ objectPosition: `${splitTopFocalX}% 50%` }}
                      className="h-full w-full object-cover"
                    />
                  ) : isYoutubeClip ? (
                    <iframe
                      key={`prv-split1-yt-${project.youtubeId}-${clip.id}-${clipStartSec}-${clipEndSec}`}
                      ref={previewYtRef}
                      title={`${clip.title} top split`}
                      src={buildYoutubeEmbedUrl(false, false)}
                      style={{
                        width: `${ytAltCropWidthPct}%`,
                        left: ytSplitTopLeftCss,
                      }}
                      className="absolute top-0 h-full max-w-none border-0 transition-[left] duration-200"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    />
                  ) : (
                    <img
                      src={project.thumbnailUrl}
                      alt={clip.title}
                      referrerPolicy="no-referrer"
                      style={{ objectPosition: `${splitTopFocalX}% 50%` }}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="relative h-1/2 w-full overflow-hidden bg-black">
                  {playableVideoUrl ? (
                    <video
                      ref={splitAltVideoRef}
                      src={playableVideoUrl}
                      muted
                      playsInline
                      style={{ objectPosition: `${splitBotFocalX}% 50%` }}
                      className="h-full w-full object-cover"
                    />
                  ) : isYoutubeClip ? (
                    <iframe
                      key={`prv-split2-yt-${project.youtubeId}-${clip.id}-${clipStartSec}-${clipEndSec}`}
                      ref={splitAltYtRef}
                      title={`${clip.title} bottom split`}
                      src={buildYoutubeEmbedUrl(true, false)}
                      style={{
                        width: `${ytAltCropWidthPct}%`,
                        left: ytSplitBotLeftCss,
                      }}
                      className="pointer-events-none absolute top-0 h-full max-w-none border-0 transition-[left] duration-200"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    />
                  ) : (
                    <img
                      src={project.thumbnailUrl}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      style={{ objectPosition: `${splitBotFocalX}% 50%` }}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
              </div>
            )}

            {!isDualSplitActive && layoutMode === 'crop' &&
              (playableVideoUrl ? (
                <video
                  ref={previewVideoRef}
                  src={playableVideoUrl}
                  muted
                  playsInline
                  onTimeUpdate={!showSourceMonitor ? handleVideoTimeUpdate : undefined}
                  style={{
                    objectPosition: `${effectiveFocalX}% 50%`,
                    transform: `scale(${punchZoom})`,
                  }}
                  className="h-full w-full object-cover transition-[transform,object-position] duration-200"
                />
              ) : isYoutubeClip ? (
                <iframe
                  key={`prv-crop-yt-${project.youtubeId}-${clip.id}-${clipStartSec}-${clipEndSec}`}
                  ref={previewYtRef}
                  title={`${clip.title} 9:16 video clip`}
                  src={buildYoutubeEmbedUrl(false, true)}
                  style={{
                    width: `${ytCropWidthPct}%`,
                    left: ytCropLeftCss,
                    transform: `scale(${punchZoom})`,
                    transformOrigin: 'center center',
                  }}
                  className="absolute top-0 h-full max-w-none border-0 transition-[left,transform] duration-200"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : project.thumbnailUrl ? (
                <img
                  src={project.thumbnailUrl}
                  alt={clip.title}
                  referrerPolicy="no-referrer"
                  style={{
                    objectPosition: `${effectiveFocalX}% 50%`,
                    transform: isPlaying
                      ? `scale(${(1.06 * punchZoom).toFixed(2)}) translateX(${panOffsetPct * -0.15}%)`
                      : `scale(${punchZoom})`,
                  }}
                  className="h-full w-full object-cover transition-transform duration-700 ease-out"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-800" />
              ))}

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />

            {/* Brand Kit Watermark Overlay */}
            {brandKit.enabled && (brandKit.logoDataUrl || brandKit.handle.trim()) && (
              <div
                className={`pointer-events-none absolute z-20 flex items-center gap-1.5 ${
                  brandKit.position === 'top-left'
                    ? 'top-3 left-3'
                    : brandKit.position === 'top-right'
                      ? 'top-3 right-3'
                      : brandKit.position === 'bottom-left'
                        ? 'bottom-7 left-3'
                        : 'bottom-7 right-3'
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
                  <span className="text-[10px] font-semibold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {brandKit.handle}
                  </span>
                )}
              </div>
            )}

            {/* Top Viral Hook Banner */}
            {hookBanner.trim() && (
              <div className="pointer-events-none absolute top-8 right-3 left-3 z-20 flex justify-center">
                <span
                  className="rounded-md px-3 py-1 text-center font-display text-[11px] font-bold tracking-wide text-white uppercase shadow-lg"
                  style={{ backgroundColor: hookAccentColor }}
                >
                  {hookBanner}
                </span>
              </div>
            )}

            {/* Live Animated Captions + Keyword Emoji Popup + Optional Bilingual Line */}
            {activeCaption && (
              <div
                className={`pointer-events-none absolute right-0 left-0 z-10 flex flex-col items-center gap-1.5 px-3 ${captionPosClass}`}
              >
                {activeCaption.emoji && (
                  <span
                    key={`emoji-${activeCaption.key}`}
                    className="mb-1 select-none text-4xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)] cap-pop-bounce"
                    aria-hidden="true"
                  >
                    {activeCaption.emoji}
                  </span>
                )}
                <CaptionOverlay
                  key={`${captionStyle.id}-${activeCaption.key}`}
                  styleDef={styledWithPos}
                  text={activeCaption.text}
                  progress={activeCaption.progress}
                  isRtl={isCaptionRtl}
                />
                {secondaryCaption && (
                  <span className="max-w-[92%] rounded bg-black/75 px-2.5 py-0.5 text-center text-[11px] font-medium text-zinc-100">
                    {secondaryCaption}
                  </span>
                )}
              </div>
            )}

            {/* Social UI Safe Zone Guides */}
            {safeZone !== 'off' && (
              <div className="pointer-events-none absolute inset-0 z-20 border border-dashed border-amber-400/60">
                <div className="absolute right-1.5 bottom-16 flex flex-col items-center gap-2.5">
                  <span className="h-7 w-7 rounded-full border border-dashed border-amber-300/75" />
                  <span className="h-7 w-7 rounded-full border border-dashed border-amber-300/75" />
                  <span className="h-7 w-7 rounded-full border border-dashed border-amber-300/75" />
                </div>
                <div className="absolute right-11 bottom-6 left-2 h-11 rounded border border-dashed border-amber-300/60 bg-amber-400/10 px-1.5 py-0.5 text-[9px] uppercase text-amber-200/90">
                  {safeZone} caption safe zone
                </div>
              </div>
            )}

            <div className="pointer-events-none absolute right-3 bottom-2 left-3 z-10 flex items-center justify-between font-mono-num text-[10px] text-white/80">
              <span>{formatTime(relativeTime)}</span>
              <div className="mx-2 h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full bg-[#FF5733] transition-[width] duration-100"
                  style={{ width: `${(relativeTime / clipDuration) * 100}%` }}
                />
              </div>
              <span>{formatTime(clipDuration)}</span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-0.5 text-center">
            <span className="text-xs text-zinc-500">
              9:16 output ·{' '}
              {isDualSplitActive && layoutMode !== 'split'
                ? 'auto-split (2 faces)'
                : `${layoutMode} mode`}
            </span>
            {project.sourceType === 'link' && !project.isDirectVideo && (
              <span className="text-[11px] text-amber-300/80">
                Estimated from link · Upload video for exact spoken captions
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Transport, Audio Mix, Dual Captions, Hook Banner & Focus */}
      <div className="space-y-3 border-t border-white/10 pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#FF5733] px-4 text-sm font-semibold text-white hover:bg-[#FF6B4A] transition-colors whitespace-nowrap"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isPlaying ? 'Pause' : 'Play Clip'}
            </button>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart clip"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#FF5733]/60 bg-[#FF5733]/15 px-3.5 text-sm font-semibold text-white hover:bg-[#FF5733] transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Export MP4
            </button>

            {project.sourceUrl && /^https?:\/\//i.test(project.sourceUrl) && (
              <button
                type="button"
                onClick={async () => {
                  if (!project.sourceUrl) return;
                  const out = await shareVideoLink(project.sourceUrl, project.title);
                  if (out === 'copied') {
                    setLinkCopied(true);
                    setTimeout(() => setLinkCopied(false), 2200);
                  }
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] transition-colors whitespace-nowrap"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4 text-[#FF6B4A]" />
                    Share
                  </>
                )}
              </button>
            )}

            {activeDub && (
              <div className="ml-1 flex items-center gap-1 rounded-lg bg-white/[0.05] p-1">
                <button
                  type="button"
                  onClick={() => onToggleDubAudio(false)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    !useDubAudio ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Original
                </button>
                <button
                  type="button"
                  onClick={() => onToggleDubAudio(true)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    useDubAudio ? 'bg-[#FF5733] text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {activeDub.targetLanguageName} Dub
                </button>
              </div>
            )}

            {canDualCaption && (
              <button
                type="button"
                onClick={() => onToggleDualCaptions(!dualCaptions)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  dualCaptions
                    ? 'border-[#FF5733] bg-[#FF5733]/15 text-white'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:text-white'
                }`}
              >
                Dual Captions
              </button>
            )}
            {playableVideoUrl && (
              <button
                type="button"
                disabled={isTrackingFaces}
                onClick={handleRunFaceTracking}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  faceCurve?.length
                    ? 'border-[#FF5733] bg-[#FF5733]/15 text-white'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:text-white'
                }`}
              >
                {isTrackingFaces
                  ? `Tracking ${trackProgress}%`
                  : faceCurve?.length
                    ? hasDualSpeakersInCurve
                      ? `2 Faces · Auto-Split Ready`
                      : `Face-Track On (${faceCurve.length} pts)`
                    : 'Auto Face-Track'}
              </button>
            )}

            {clipSilences.length > 0 && (
              <button
                type="button"
                onClick={() => onToggleSkipSilence(!skipSilence)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  skipSilence
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:text-white'
                }`}
              >
                Skip Silence ({clipSilences.length} · -{silenceSavedSec.toFixed(1)}s)
              </button>
            )}

            {fillerCount > 0 && (
              <button
                type="button"
                onClick={() => onToggleRemoveFillers(!removeFillers)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  removeFillers
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:text-white'
                }`}
              >
                Clean Fillers ({fillerCount})
              </button>
            )}
          </div>

          <label className="flex items-center gap-3 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <MoveHorizontal className="h-3.5 w-3.5 text-zinc-400" />
              Reframe focus
            </span>
            <input
              type="range"
              min={15}
              max={85}
              value={Math.round(effectiveFocalX)}
              onChange={(e) => {
                if (faceCurve?.length) onFaceCurveChange(clip.id, undefined);
                onFocalXChange(Number(e.target.value));
              }}
              className="h-1.5 w-28 cursor-pointer accent-[#FF5733]"
            />
            <span className="w-9 text-right font-mono-num text-zinc-300">
              {Math.round(effectiveFocalX)}%
            </span>
          </label>
        </div>

        {trackError && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {trackError}
          </p>
        )}

        {/* Optional Hook Banner Input + Audio Mix Sliders */}
        <div className="flex flex-wrap items-center gap-4">
          <input
            type="text"
            value={hookBanner}
            onChange={(e) => onHookBannerChange(e.target.value)}
            placeholder="Optional top hook banner (e.g. WAIT FOR IT)"
            className="h-9 min-w-[220px] flex-1 rounded-lg border border-white/10 bg-[#111114] px-3 text-xs text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
          />

          {activeDub && useDubAudio && (
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
              <label className="flex items-center gap-2 whitespace-nowrap">
                Original BG {Math.round(originalVolume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={originalVolume}
                  onChange={(e) => onOriginalVolumeChange(Number(e.target.value))}
                  className="h-1.5 w-20 accent-zinc-300"
                />
              </label>
              <label className="flex items-center gap-2 whitespace-nowrap">
                Dub Voice {Math.round(dubVolume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={dubVolume}
                  onChange={(e) => onDubVolumeChange(Number(e.target.value))}
                  className="h-1.5 w-20 accent-[#FF5733]"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
