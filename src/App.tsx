import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Link2,
  Loader2,
  Radio,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { CAPTION_STYLES } from './data/captionStyles';
import { LANGUAGES } from './data/languages';
import { SAMPLE_PROJECTS } from './data/sampleProjects';
import {
  ActiveTab,
  BrandKit,
  CaptionStyle,
  ClipCandidate,
  DubTrack,
  FaceKeyframe,
  LayoutMode,
  SafeZoneMode,
  TranscriptSegment,
  VideoProject,
} from './types';
import {
  extractMediaForAnalysis,
  formatTime,
} from './utils/media';
import { parseApiJson } from './utils/api';
import {
  loadAllDubTracksFromDb,
  loadAllProjectsFromDb,
  loadBrandKit,
  saveBrandKit,
  saveDubTrackToDb,
  saveMediaBlob,
  saveProjectToDb,
} from './utils/storage';
import { AutoClipperModule } from './components/AutoClipperModule';
import { BrandKitModal } from './components/BrandKitModal';
import { CaptionGallery } from './components/CaptionGallery';
import { CaptionRemoverStudio } from './components/CaptionRemoverStudio';
import { CaptionOverlay } from './components/CaptionRenderer';
import { DubbingStudio } from './components/DubbingStudio';
import { EngagementTimeline } from './components/EngagementTimeline';
import { ExportModal } from './components/ExportModal';
import {
  ClipLengthPreset,
  LinkPreviewCard,
  LinkPreviewData,
} from './components/LinkPreviewCard';
import { LiveStreamStudio } from './components/LiveStreamStudio';
import { SocialKitPanel } from './components/SocialKitPanel';
import { VideoPreviewStage } from './components/VideoPreviewStage';

const HISTORY_STORAGE_KEY = 'clippeak_saved_projects_v1';

function isLikelyLiveUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  return (
    lower.includes('twitch.tv/') ||
    lower.includes('kick.com/') ||
    lower.includes('youtube.com/live/') ||
    lower.includes('.m3u8')
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('clip');
  const [savedProjects, setSavedProjects] = useState<VideoProject[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as VideoProject[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore corrupt localStorage
    }
    return [];
  });

  const allProjects = useMemo(() => {
    const seen = new Set<string>();
    const combined: VideoProject[] = [];
    for (const item of [...savedProjects, ...SAMPLE_PROJECTS]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [savedProjects]);

  const [project, setProject] = useState<VideoProject>(SAMPLE_PROJECTS[0]);
  const [selectedClipId, setSelectedClipId] = useState<string>(SAMPLE_PROJECTS[0].clips[0].id);
  const [currentTime, setCurrentTime] = useState<number>(SAMPLE_PROJECTS[0].clips[0].startTime);
  const [focalX, setFocalX] = useState<number>(SAMPLE_PROJECTS[0].clips[0].focalX);
  const [selectedStyle, setSelectedStyle] = useState<CaptionStyle>(CAPTION_STYLES[0]);
  const [captionPosition, setCaptionPosition] = useState<'bottom' | 'center' | 'top'>('bottom');
  const [showSourceMonitor, setShowSourceMonitor] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  // Studio Pro controls
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('crop');
  const [safeZone, setSafeZone] = useState<SafeZoneMode>('off');
  const [autoZoom, setAutoZoom] = useState(false);
  const [hookBanner, setHookBanner] = useState('');
  const [dualCaptions, setDualCaptions] = useState(false);
  const [originalVolume, setOriginalVolume] = useState(0.2);
  const [dubVolume, setDubVolume] = useState(1);

  // New Pro features: clipCount, Brand Kit, Face-Track curves, Silence & Filler cleanup
  const [clipCount, setClipCount] = useState<number>(10);
  const [brandKit, setBrandKit] = useState<BrandKit>(() => loadBrandKit());
  const [brandKitOpen, setBrandKitOpen] = useState(false);
  const [faceCurvesByClip, setFaceCurvesByClip] = useState<Record<string, FaceKeyframe[]>>({});
  const [skipSilence, setSkipSilence] = useState(false);
  const [removeFillers, setRemoveFillers] = useState(false);
  const [emojiPopups, setEmojiPopups] = useState(true);
  const [autoSplitDual, setAutoSplitDual] = useState(true);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);

  // Live stream state
  const [liveProject, setLiveProject] = useState<VideoProject | null>(null);
  const [isAnalyzingLive, setIsAnalyzingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [linkInput, setLinkInput] = useState('');
  const [linkPreview, setLinkPreview] = useState<LinkPreviewData | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [clipLength, setClipLength] = useState<ClipLengthPreset>('medium');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [dubTracksByClip, setDubTracksByClip] = useState<Record<string, Record<string, DubTrack>>>({});
  const [activeDubCode, setActiveDubCode] = useState<string | null>(null);
  const [useDubAudio, setUseDubAudio] = useState(false);
  const [translatedCaptionOverride, setTranslatedCaptionOverride] = useState<Record<string, TranscriptSegment[]>>({});
  const [editingSegIdx, setEditingSegIdx] = useState<number | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoredBlobUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    saveBrandKit(brandKit);
  }, [brandKit]);

  // Hydrate saved projects (including uploaded video blobs) and AI dub tracks from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [dbProjects, dbDubs] = await Promise.all([
          loadAllProjectsFromDb(),
          loadAllDubTracksFromDb(),
        ]);
        if (cancelled) return;

        if (dbProjects.length > 0) {
          for (const p of dbProjects) {
            if (p.localVideoUrl) {
              restoredBlobUrlsRef.current.push(p.localVideoUrl);
            }
          }

          setSavedProjects((prev) => {
            const seen = new Set<string>();
            const merged: VideoProject[] = [];
            for (const item of [...dbProjects, ...prev]) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            }
            return merged.slice(0, 14);
          });

          const firstLive = dbProjects.find((p) =>
            Boolean(p.liveInfo?.isLive || p.isHlsStream)
          );
          if (firstLive) {
            setLiveProject((curr) => curr || firstLive);
          }
        }

        const dubEntries = Object.entries(dbDubs);
        if (dubEntries.length > 0) {
          for (const [, langMap] of dubEntries) {
            for (const dub of Object.values(langMap)) {
              if (dub.audioUrl) {
                restoredBlobUrlsRef.current.push(dub.audioUrl);
              }
            }
          }
          setDubTracksByClip((prev) => {
            const next = { ...prev };
            for (const [clipId, map] of dubEntries) {
              next[clipId] = { ...map, ...(next[clipId] || {}) };
            }
            return next;
          });
        }
      } catch {
        // IndexedDB unavailable in restricted browsing context
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const u of restoredBlobUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      restoredBlobUrlsRef.current = [];
    };
  }, []);

  // Persist link-based project metadata cleanly in localStorage as well
  useEffect(() => {
    try {
      const serializable = savedProjects
        .filter((p) => p.sourceType === 'link')
        .slice(0, 8);
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore quota issues
    }
  }, [savedProjects]);

  const selectedClip: ClipCandidate = useMemo(() => {
    return project.clips.find((c) => c.id === selectedClipId) || project.clips[0];
  }, [project.clips, selectedClipId]);

  const clipDubMap = dubTracksByClip[selectedClip.id] || {};
  const activeDub = activeDubCode ? clipDubMap[activeDubCode] || null : null;
  const hasCaptionOverride = Boolean(translatedCaptionOverride[selectedClip.id]?.length);

  const activeSegments: TranscriptSegment[] = useMemo(() => {
    if (useDubAudio && activeDub?.translatedSegments?.length) {
      return activeDub.translatedSegments;
    }
    if (translatedCaptionOverride[selectedClip.id]?.length) {
      return translatedCaptionOverride[selectedClip.id];
    }
    return selectedClip.transcript;
  }, [useDubAudio, activeDub, translatedCaptionOverride, selectedClip]);

  const activeLanguageName =
    useDubAudio && activeDub
      ? activeDub.targetLanguageName
      : hasCaptionOverride
        ? 'Translated'
        : project.sourceLanguage;

  const isShowingTranslation = (useDubAudio && Boolean(activeDub)) || hasCaptionOverride;

  const loadProject = (nextProject: VideoProject) => {
    setProject(nextProject);
    const firstClip = nextProject.clips[0];
    setSelectedClipId(firstClip.id);
    setFocalX(firstClip.focalX);
    setCurrentTime(firstClip.startTime);
    setActiveDubCode(null);
    setUseDubAudio(false);
    setEditingSegIdx(null);
    setAnalyzeError(null);
  };

  const handleSelectClip = (clip: ClipCandidate) => {
    setSelectedClipId(clip.id);
    setFocalX(clip.focalX);
    setCurrentTime(clip.startTime);
    setActiveDubCode(null);
    setUseDubAudio(false);
    setEditingSegIdx(null);
  };

  const handleTrimClip = (clipId: string, startTime: number, endTime: number) => {
    setProject((prev) => {
      const updated: VideoProject = {
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === clipId ? { ...c, startTime, endTime } : c
        ),
      };
      if (prev.sourceType !== 'sample') {
        saveProjectToDb(updated).catch(() => {});
      }
      return updated;
    });
    setSavedProjects((prev) =>
      prev.map((p) =>
        p.id === project.id
          ? {
              ...p,
              clips: p.clips.map((c) =>
                c.id === clipId ? { ...c, startTime, endTime } : c
              ),
            }
          : p
      )
    );
    if (currentTime < startTime) setCurrentTime(startTime);
    if (currentTime > endTime) setCurrentTime(endTime);
  };

  const handleEditSegmentText = (idx: number, nextText: string) => {
    if (useDubAudio && activeDub) {
      const updated = activeDub.translatedSegments.map((s, i) =>
        i === idx ? { ...s, text: nextText } : s
      );
      const nextDub: DubTrack = {
        ...activeDub,
        translatedSegments: updated,
        translatedFullText: updated.map((u) => u.text).join(' '),
      };
      setDubTracksByClip((prev) => ({
        ...prev,
        [selectedClip.id]: {
          ...(prev[selectedClip.id] || {}),
          [activeDub.targetLanguageCode]: nextDub,
        },
      }));
      saveDubTrackToDb(selectedClip.id, nextDub).catch(() => {});
      return;
    }

    if (hasCaptionOverride) {
      setTranslatedCaptionOverride((prev) => ({
        ...prev,
        [selectedClip.id]: (prev[selectedClip.id] || []).map((s, i) =>
          i === idx ? { ...s, text: nextText } : s
        ),
      }));
      return;
    }

    setProject((prev) => {
      const updated: VideoProject = {
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === selectedClip.id
            ? {
                ...c,
                transcript: c.transcript.map((s, i) =>
                  i === idx ? { ...s, text: nextText } : s
                ),
              }
            : c
        ),
      };
      if (prev.sourceType !== 'sample') {
        saveProjectToDb(updated).catch(() => {});
      }
      return updated;
    });
  };

  const handleResetCaptions = () => {
    setTranslatedCaptionOverride((prev) => {
      const next = { ...prev };
      delete next[selectedClip.id];
      return next;
    });
    setUseDubAudio(false);
    setEditingSegIdx(null);
  };

  const handleAnalyzeLive = async (rawUrl: string, requestedCount?: number) => {
    const clean = rawUrl.trim();
    if (!clean) {
      setLiveError('Paste a YouTube Live, Twitch, Kick, or HLS .m3u8 stream link.');
      return;
    }
    setLiveError(null);
    setIsAnalyzingLive(true);
    try {
      const response = await fetch('/api/analyze-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean, clipCount: requestedCount ?? clipCount }),
      });
      const data = await parseApiJson<any>(response, 'Could not load that live stream link.');
      if (!response.ok) {
        throw new Error(data.error || 'Could not load that live stream link.');
      }

      const newLiveProj: VideoProject = {
        id: `live-${Date.now()}`,
        sourceType: 'link',
        sourceUrl: data.sourceUrl || clean,
        youtubeId: data.youtubeId,
        isDirectVideo: data.isDirectVideo,
        isHlsStream: data.isHlsStream,
        liveInfo: data.liveInfo,
        thumbnailUrl: data.thumbnailUrl,
        title: data.title,
        channel: data.channel,
        durationSeconds: data.durationSeconds,
        summary: data.summary,
        sourceLanguage: data.sourceLanguage,
        sourceLanguageCode: data.sourceLanguageCode,
        engagementCurve: data.engagementCurve,
        clips: data.clips,
        sources: data.sources,
        createdAt: Date.now(),
      };
      setLiveProject(newLiveProj);
      setSavedProjects((prev) => [newLiveProj, ...prev.slice(0, 12)]);
      saveProjectToDb(newLiveProj).catch(() => {});
      if (newLiveProj.clips?.[0]?.hookLine && !hookBanner) {
        setHookBanner(newLiveProj.clips[0].hookLine);
      }
      setActiveTab('live');
    } catch (err) {
      setLiveError(
        err instanceof Error ? err.message : 'Unable to analyze this live stream.'
      );
    } finally {
      setIsAnalyzingLive(false);
    }
  };

  // Instantly fetch free video preview metadata whenever user pastes/types a valid video URL
  useEffect(() => {
    const clean = linkInput.trim();
    if (!clean) {
      setLinkPreview(null);
      setIsLoadingPreview(false);
      return;
    }

    let isHttp = false;
    try {
      const parsed = new URL(clean);
      isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      isHttp = false;
    }
    if (!isHttp) {
      setLinkPreview(null);
      setIsLoadingPreview(false);
      return;
    }

    // Already previewing this exact URL
    if (linkPreview?.url === clean) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setAnalyzeError(null);
      setIsLoadingPreview(true);
      try {
        const res = await fetch(`/api/preview-link?url=${encodeURIComponent(clean)}`, {
          signal: controller.signal,
        });
        const data = await parseApiJson<LinkPreviewData & { error?: string }>(
          res,
          'Could not preview this video link.'
        );
        if (!res.ok) throw new Error(data.error || 'Could not preview this video link.');
        setLinkPreview(data);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setLinkPreview(null);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingPreview(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [linkInput]);

  const handleStartClippingFromPreview = async (overrideUrl?: string) => {
    const clean = (overrideUrl ?? linkPreview?.url ?? linkInput).trim();
    if (!clean) {
      setAnalyzeError('Paste any YouTube, live stream, or direct video URL.');
      return;
    }

    // Automatically route live stream links to the dedicated 9:16 Live Stream Studio
    if (linkPreview?.isLive || isLikelyLiveUrl(clean)) {
      setLinkInput('');
      setLinkPreview(null);
      await handleAnalyzeLive(clean, clipCount);
      return;
    }

    setAnalyzeError(null);
    setIsAnalyzing(true);
    setAnalyzeStatus(`Finding ${clipCount} peak clips from this video...`);
    try {
      const response = await fetch('/api/analyze-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean, clipCount, clipLength }),
      });
      const data = await parseApiJson<any>(response, 'Could not analyze that video link.');
      if (!response.ok) {
        throw new Error(data.error || 'Could not analyze that video link.');
      }

      const newProj: VideoProject = {
        id: `link-${Date.now()}`,
        sourceType: 'link',
        sourceUrl: data.sourceUrl || clean,
        youtubeId: data.youtubeId,
        isDirectVideo: data.isDirectVideo,
        thumbnailUrl: data.thumbnailUrl,
        title: data.title,
        channel: data.channel,
        durationSeconds: data.durationSeconds,
        summary: data.summary,
        sourceLanguage: data.sourceLanguage,
        sourceLanguageCode: data.sourceLanguageCode,
        engagementCurve: data.engagementCurve,
        clips: data.clips,
        sources: data.sources,
        createdAt: Date.now(),
      };
      setSavedProjects((prev) => [newProj, ...prev.slice(0, 12)]);
      saveProjectToDb(newProj).catch(() => {});
      loadProject(newProj);
      setLinkInput('');
      setLinkPreview(null);
      setActiveTab('clip');
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'Unable to analyze this video link.'
      );
    } finally {
      setIsAnalyzing(false);
      setAnalyzeStatus(null);
    }
  };

  const handleAnalyzeLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = linkInput.trim();
    if (!clean) {
      setAnalyzeError('Paste any YouTube, live stream, or direct video URL.');
      return;
    }

    // If preview is not loaded yet for this URL, show video preview first instead of auto-clipping
    if (!linkPreview || linkPreview.url !== clean) {
      setAnalyzeError(null);
      setIsLoadingPreview(true);
      try {
        const res = await fetch(`/api/preview-link?url=${encodeURIComponent(clean)}`);
        const data = await parseApiJson<LinkPreviewData & { error?: string }>(
          res,
          'Could not load video preview.'
        );
        if (!res.ok) throw new Error(data.error || 'Could not load video preview.');
        setLinkPreview(data);
      } catch (err) {
        setAnalyzeError(err instanceof Error ? err.message : 'Could not load video preview.');
      } finally {
        setIsLoadingPreview(false);
      }
      return;
    }

    await handleStartClippingFromPreview(clean);
  };

  const handleVideoFileSelected = async (file: File | null) => {
    if (!file) return;
    setAnalyzeError(null);
    setIsAnalyzing(true);
    setAnalyzeStatus('Extracting full-length audio track, silences & video frames...');
    try {
      const localVideoUrl = URL.createObjectURL(file);
      const extracted = await extractMediaForAnalysis(file);

      // For videos > ~4.3 min, transcribe every chunk sequentially up to 60 min
      let stitchedTranscript = '';
      const allSegments: TranscriptSegment[] = [];
      if (extracted.audioChunks.length > 0) {
        const parts: string[] = [];
        for (let i = 0; i < extracted.audioChunks.length; i++) {
          const ch = extracted.audioChunks[i];
          setAnalyzeStatus(
            `Transcribing exact speech (part ${i + 1} of ${extracted.audioChunks.length})...`
          );
          const chunkRes = await fetch('/api/transcribe-chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ch),
          });
          if (chunkRes.ok) {
            try {
              const chunkData = await parseApiJson<{
                text?: string;
                segments?: TranscriptSegment[];
              }>(chunkRes);
              if (chunkData?.text) parts.push(chunkData.text);
              if (Array.isArray(chunkData?.segments) && chunkData.segments.length > 0) {
                allSegments.push(...chunkData.segments);
              }
            } catch {
              // Skip chunk gracefully if proxy returned non-JSON
            }
          } else if (chunkRes.status === 429) {
            // Brief cooldown if server still hit RPM limit after retries
            await new Promise((r) => setTimeout(r, 2000));
          }
          if (i < extracted.audioChunks.length - 1) {
            await new Promise((r) => setTimeout(r, 900));
          }
        }
        stitchedTranscript = parts.join('\n');
      }

      setAnalyzeStatus(`Finding ${clipCount} peak clips & syncing captions...`);
      const response = await fetch('/api/analyze-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          durationSeconds: extracted.durationSeconds,
          audioBase64: stitchedTranscript ? undefined : extracted.audioBase64,
          audioMimeType: extracted.audioMimeType,
          fullTranscript: stitchedTranscript || undefined,
          fullSegments: allSegments.length > 0 ? allSegments : undefined,
          frames: extracted.frames,
          clipCount,
        }),
      });
      const data = await parseApiJson<any>(
        response,
        'AI analysis failed for this uploaded video.'
      );
      if (!response.ok) {
        throw new Error(data.error || 'AI analysis failed for this uploaded video.');
      }

      const projId = `upload-${Date.now()}`;
      const newProj: VideoProject = {
        id: projId,
        sourceType: 'upload',
        localVideoUrl,
        fileName: file.name,
        thumbnailUrl: extracted.thumbnailUrl,
        title: data.title,
        channel: data.channel,
        durationSeconds: data.durationSeconds,
        analyzedSeconds: extracted.analyzedSeconds,
        audioTruncated: extracted.audioTruncated,
        transcriptChunks: extracted.audioChunks.length || 1,
        silenceRegions: extracted.silenceRegions,
        summary: data.summary,
        sourceLanguage: data.sourceLanguage,
        sourceLanguageCode: data.sourceLanguageCode,
        engagementCurve: data.engagementCurve,
        clips: data.clips,
        rawTranscript: data.rawTranscript,
        createdAt: Date.now(),
      };
      setSavedProjects((prev) => [newProj, ...prev.slice(0, 12)]);
      saveProjectToDb(newProj).catch(() => {});
      saveMediaBlob(`video:${projId}`, file).catch(() => {});
      loadProject(newProj);
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'Could not process the uploaded video.'
      );
    } finally {
      setIsAnalyzing(false);
      setAnalyzeStatus(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDubCreated = (dub: DubTrack) => {
    setDubTracksByClip((prev) => ({
      ...prev,
      [selectedClip.id]: {
        ...(prev[selectedClip.id] || {}),
        [dub.targetLanguageCode]: dub,
      },
    }));
    saveDubTrackToDb(selectedClip.id, dub).catch(() => {});
    setActiveDubCode(dub.targetLanguageCode);
    setUseDubAudio(true);
  };

  const handleAttachVideoToProject = (file: File) => {
    const localVideoUrl = URL.createObjectURL(file);
    restoredBlobUrlsRef.current.push(localVideoUrl);
    const updated: VideoProject = {
      ...project,
      localVideoUrl,
      fileName: file.name,
    };
    setProject(updated);
    setSavedProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      return exists
        ? prev.map((p) => (p.id === updated.id ? updated : p))
        : [updated, ...prev.slice(0, 12)];
    });
    saveProjectToDb(updated).catch(() => {});
    saveMediaBlob(`video:${updated.id}`, file).catch(() => {});
  };

  const handleSelectDub = (code: string | null) => {
    setActiveDubCode(code);
    setUseDubAudio(Boolean(code));
  };

  const handleSegmentsTranslated = (segments: TranscriptSegment[]) => {
    setTranslatedCaptionOverride((prev) => ({
      ...prev,
      [selectedClip.id]: segments,
    }));
    setUseDubAudio(false);
  };

  const quickCaptionStyles = useMemo(() => {
    const picked = [
      selectedStyle,
      ...CAPTION_STYLES.filter((s) => s.id !== selectedStyle.id),
    ];
    return picked.slice(0, 6);
  }, [selectedStyle]);

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F5]">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleVideoFileSelected(e.target.files?.[0] || null)}
      />

      {/* Mobile-safe 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-16 sm:gap-8 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveTab('clip')}
            className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 sm:text-lg"
          >
            ClipPeak
          </button>

          <nav className="flex items-center gap-2.5 overflow-x-auto sm:gap-6" aria-label="Workspace views">
            {(
              [
                { id: 'clip', label: 'Clip Studio', shortLabel: 'Clips' },
                { id: 'autoclip', label: 'Auto Clipper', shortLabel: 'Auto' },
                { id: 'live', label: 'Live 9:16', shortLabel: 'Live' },
                { id: 'dub', label: 'AI Dubbing', shortLabel: 'Dub' },
                { id: 'captions', label: 'Caption Styles', shortLabel: 'Styles' },
                { id: 'clean', label: 'Remove Captions', shortLabel: 'Clean' },
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                  {active && (
                    <span className="absolute right-0 -bottom-[15px] left-0 h-[2px] bg-[#FF5733] sm:-bottom-[19px]" />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="h-8 rounded-lg bg-[#FF5733] px-3 text-xs font-semibold text-white hover:bg-[#FF6B4A] transition-colors whitespace-nowrap shrink-0 sm:h-9 sm:px-4 sm:text-sm"
          >
            <span className="sm:hidden">Export</span>
            <span className="hidden sm:inline">Export Clip</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {activeTab === 'clip' && (
          <div className="space-y-8">
            <section className="space-y-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                    Peak Video Clipper & 9:16 Studio
                  </h1>
                  <p className="text-sm text-zinc-400">
                    Paste any video or live stream link to convert into 9:16, or upload to dub into {LANGUAGES.length}+ languages with {CAPTION_STYLES.length} animated captions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                  <span>16:9 → 9:16 & Live</span>
                  <span aria-hidden="true">·</span>
                  <span>{LANGUAGES.length} dub languages</span>
                  <span aria-hidden="true">·</span>
                  <span>{CAPTION_STYLES.length} live captions</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setBrandKitOpen(true)}
                    className="font-medium text-zinc-200 underline underline-offset-4 hover:text-[#FF6B4A] transition-colors"
                  >
                    Brand Kit {brandKit.handle ? `(${brandKit.handle})` : ''}
                  </button>
                </div>
              </div>

              <form onSubmit={handleAnalyzeLink} className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="url"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="Paste YouTube, Live Stream (Twitch/Kick/HLS), Vimeo, or .mp4 link..."
                    className="h-12 w-full rounded-lg border border-white/12 bg-[#111114] pr-4 pl-10 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
                  />
                </div>

                <select
                  value={clipCount}
                  onChange={(e) => setClipCount(Number(e.target.value))}
                  aria-label="Number of clips to generate"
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
                  disabled={isAnalyzing || isAnalyzingLive || isLoadingPreview}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-5 text-sm font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {isAnalyzing || isAnalyzingLive ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Clipping...
                    </>
                  ) : isLoadingPreview ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading...
                    </>
                  ) : linkPreview && linkPreview.url === linkInput.trim() ? (
                    <>
                      Start Clipping
                      <ArrowRight className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Load Video
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-5 text-sm font-medium text-white hover:bg-white/[0.09] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="h-4 w-4" />
                  Upload Video
                </button>
              </form>

              {/* Instant Video Preview + Clipping Operations directly below the link bar */}
              <LinkPreviewCard
                preview={linkPreview}
                loading={isLoadingPreview}
                clipCount={clipCount}
                onClipCountChange={setClipCount}
                clipLength={clipLength}
                onClipLengthChange={setClipLength}
                layoutMode={layoutMode}
                onLayoutModeChange={setLayoutMode}
                isStarting={isAnalyzing || isAnalyzingLive}
                onStartClipping={() => handleStartClippingFromPreview()}
                onClear={() => {
                  setLinkPreview(null);
                  setLinkInput('');
                  setAnalyzeError(null);
                }}
              />

              {analyzeStatus && (
                <div className="flex items-center gap-2.5 text-xs text-zinc-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5733]" />
                  <span>{analyzeStatus}</span>
                </div>
              )}

              {analyzeError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                  {analyzeError}
                </div>
              )}

              {project.audioTruncated && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                  Audio transcription analyzed the first {formatTime(project.analyzedSeconds || 300)} of this upload for fast browser processing; visual keyframes cover the full video.
                </div>
              )}

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="shrink-0 text-xs text-zinc-500">Projects:</span>
                {allProjects.map((item) => {
                  const active = item.id === project.id;
                  const isLive = Boolean(item.liveInfo?.isLive || item.isHlsStream);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (isLive) {
                          setLiveProject(item);
                          setActiveTab('live');
                        } else {
                          loadProject(item);
                        }
                      }}
                      className={`inline-flex shrink-0 items-center gap-2 rounded-md border px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
                        active && !isLive
                          ? 'border-[#FF5733] bg-[#FF5733]/12 text-white'
                          : 'border-white/8 bg-[#111114] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                      }`}
                    >
                      {isLive && <Radio className="h-3 w-3 text-[#FF5733]" />}
                      <span className="max-w-[190px] truncate">{item.title}</span>
                      <span className="font-mono-num text-[10px] opacity-70">
                        {isLive ? 'LIVE' : formatTime(item.durationSeconds)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="grid grid-cols-1 gap-8 xl:grid-cols-[1fr_360px]">
              <div className="space-y-6">
                <VideoPreviewStage
                  project={project}
                  clip={selectedClip}
                  captionStyle={selectedStyle}
                  focalX={focalX}
                  onFocalXChange={setFocalX}
                  currentTime={currentTime}
                  onTimeUpdate={setCurrentTime}
                  activeDub={activeDub}
                  useDubAudio={useDubAudio}
                  onToggleDubAudio={setUseDubAudio}
                  activeSegments={activeSegments}
                  originalSegments={selectedClip.transcript}
                  dualCaptions={dualCaptions}
                  onToggleDualCaptions={setDualCaptions}
                  captionPosition={captionPosition}
                  onCaptionPositionChange={setCaptionPosition}
                  showSourceMonitor={showSourceMonitor}
                  onToggleSourceMonitor={() => setShowSourceMonitor((s) => !s)}
                  layoutMode={layoutMode}
                  onLayoutModeChange={setLayoutMode}
                  safeZone={safeZone}
                  onSafeZoneChange={setSafeZone}
                  autoZoom={autoZoom}
                  onToggleAutoZoom={setAutoZoom}
                  hookBanner={hookBanner}
                  onHookBannerChange={setHookBanner}
                  originalVolume={originalVolume}
                  onOriginalVolumeChange={setOriginalVolume}
                  dubVolume={dubVolume}
                  onDubVolumeChange={setDubVolume}
                  brandKit={brandKit}
                  faceCurve={faceCurvesByClip[selectedClip.id]}
                  onFaceCurveChange={(clipId, curve) => {
                    setFaceCurvesByClip((prev) => {
                      const next = { ...prev };
                      if (curve && curve.length > 0) {
                        next[clipId] = curve;
                      } else {
                        delete next[clipId];
                      }
                      return next;
                    });
                  }}
                  skipSilence={skipSilence}
                  onToggleSkipSilence={setSkipSilence}
                  removeFillers={removeFillers}
                  onToggleRemoveFillers={setRemoveFillers}
                  emojiPopups={emojiPopups}
                  onToggleEmojiPopups={setEmojiPopups}
                  autoSplitDual={autoSplitDual}
                  onToggleAutoSplitDual={setAutoSplitDual}
                  captionsEnabled={captionsEnabled}
                  onToggleCaptionsEnabled={setCaptionsEnabled}
                  onOpenExport={() => setExportOpen(true)}
                />

                <EngagementTimeline
                  curve={project.engagementCurve}
                  duration={project.durationSeconds}
                  clips={project.clips}
                  selectedClipId={selectedClip.id}
                  currentTime={currentTime}
                  onSelectClip={handleSelectClip}
                  onSeek={setCurrentTime}
                  onTrimClip={handleTrimClip}
                />

                {project.sources && project.sources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/8 pt-4 text-xs text-zinc-500">
                    <span>Sources:</span>
                    {project.sources.map((src, idx) => (
                      <a
                        key={`${src.url}-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="max-w-[260px] truncate text-zinc-400 underline underline-offset-2 hover:text-white"
                      >
                        {src.title || src.url}
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <aside className="space-y-6 xl:border-l xl:border-white/8 xl:pl-7">
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-base font-semibold text-white">
                      Detected Peak Clips
                    </h2>
                    <span className="font-mono-num text-xs text-zinc-500">
                      {project.clips.length} hikes
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {project.clips.map((clip) => {
                      const active = clip.id === selectedClip.id;
                      const dur = Math.max(1, clip.endTime - clip.startTime);
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={() => handleSelectClip(clip)}
                          className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                            active
                              ? 'border-[#FF5733] bg-[#FF5733]/10'
                              : 'border-white/8 bg-[#111114] hover:border-white/20 hover:bg-[#16161A]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-white">{clip.title}</p>
                            <span
                              className={`shrink-0 font-mono-num text-xs font-semibold ${
                                active ? 'text-[#FF784F]' : 'text-zinc-300'
                              }`}
                            >
                              {clip.peakScore}%
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                            {clip.reason}
                          </p>
                          <div className="mt-2 flex items-center gap-2 font-mono-num text-[11px] text-zinc-500">
                            <span>
                              {formatTime(clip.startTime)}–{formatTime(clip.endTime)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{dur}s</span>
                            <span aria-hidden="true">·</span>
                            <span>9:16</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* AI Viral Social Kit Generator */}
                <SocialKitPanel
                  clip={selectedClip}
                  languageName={activeLanguageName}
                  onApplyHookBanner={(h) => setHookBanner(h)}
                />

                <div className="space-y-3 border-t border-white/8 pt-5">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-base font-semibold text-white">
                      Caption Animation
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('captions')}
                      className="text-xs font-medium text-[#FF6B4A] hover:text-[#FF8A65] transition-colors"
                    >
                      All {CAPTION_STYLES.length} styles →
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {quickCaptionStyles.map((st) => {
                      const active = st.id === selectedStyle.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setSelectedStyle(st)}
                          className={`group overflow-hidden rounded-lg border text-left transition-colors ${
                            active
                              ? 'border-[#FF5733] bg-[#17171B]'
                              : 'border-white/8 bg-[#111114] hover:border-white/20'
                          }`}
                        >
                          <div className="flex h-16 items-center justify-center overflow-hidden bg-zinc-950 px-2">
                            <CaptionOverlay
                              styleDef={st}
                              text={st.previewWords.slice(0, 2).join(' ')}
                              compact
                              isPaused
                            />
                          </div>
                          <p className="truncate px-2.5 py-1.5 text-[11px] font-medium text-zinc-300">
                            {st.name}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/8 pt-5">
                  <div className="space-y-1">
                    <h2 className="font-display text-base font-semibold text-white">
                      AI Multi-Language Dub
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Translate & synthesize this peak clip into Hindi, Hinglish, Spanish, Japanese, and 100+ more languages (single or dual-speaker podcast mode).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dub')}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] text-sm font-medium text-white hover:bg-white/[0.09] transition-colors"
                  >
                    <Sparkles className="h-4 w-4 text-[#FF5733]" />
                    Open {LANGUAGES.length}-Language Dubbing
                  </button>
                </div>

                {/* Inline Editable Clip Transcript with Reset */}
                <div className="space-y-2.5 border-t border-white/8 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-medium text-zinc-300">
                      Captions ({activeLanguageName})
                    </h3>
                    {(hasCaptionOverride || useDubAudio) && (
                      <button
                        type="button"
                        onClick={handleResetCaptions}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FF6B4A] hover:text-[#FF8A65] transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Click any line to seek or double-click to edit text.
                  </p>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {activeSegments.map((seg, idx) => {
                      const active = currentTime >= seg.start && currentTime <= seg.end;
                      const isEditing = editingSegIdx === idx;
                      return (
                        <div
                          key={idx}
                          className={`flex items-start gap-2.5 rounded-md px-2 py-1.5 text-xs transition-colors ${
                            active
                              ? 'bg-white/[0.08] text-white'
                              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setCurrentTime(seg.start)}
                            className="shrink-0 pt-0.5 font-mono-num text-zinc-500 hover:text-white"
                          >
                            {formatTime(seg.start)}
                          </button>
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={seg.text}
                              onChange={(e) => handleEditSegmentText(idx, e.target.value)}
                              onBlur={() => setEditingSegIdx(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') {
                                  setEditingSegIdx(null);
                                }
                              }}
                              className="w-full rounded border border-[#FF5733] bg-[#09090B] px-1.5 py-0.5 text-xs text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCurrentTime(seg.start)}
                              onDoubleClick={() => setEditingSegIdx(idx)}
                              title="Double-click to edit caption text"
                              className="flex-1 text-left"
                            >
                              {seg.text}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </aside>
            </section>
          </div>
        )}

        {activeTab === 'live' && (
          <LiveStreamStudio
            liveProject={liveProject}
            captionStyle={selectedStyle}
            layoutMode={layoutMode}
            onLayoutModeChange={setLayoutMode}
            safeZone={safeZone}
            onSafeZoneChange={setSafeZone}
            hookBanner={hookBanner}
            onHookBannerChange={setHookBanner}
            brandKit={brandKit}
            clipCount={clipCount}
            onClipCountChange={setClipCount}
            onAnalyzeLive={handleAnalyzeLive}
            isAnalyzing={isAnalyzingLive}
            error={liveError}
          />
        )}

        {activeTab === 'dub' && (
          <DubbingStudio
            project={project}
            clip={selectedClip}
            dubTracks={clipDubMap}
            activeDubCode={activeDubCode}
            onDubCreated={handleDubCreated}
            onSelectDub={handleSelectDub}
            onUploadRequest={() => fileInputRef.current?.click()}
            onSegmentsTranslated={handleSegmentsTranslated}
            hasCaptionOverride={hasCaptionOverride}
            onResetCaptions={handleResetCaptions}
          />
        )}

        {activeTab === 'captions' && (
          <CaptionGallery
            selectedStyleId={selectedStyle.id}
            previewImageUrl={project.thumbnailUrl}
            onSelectStyle={(style) => {
              setSelectedStyle(style);
              setActiveTab('clip');
            }}
          />
        )}

        {activeTab === 'clean' && (
          <CaptionRemoverStudio
            onSendToClipStudio={(cleanedFile) => {
              setActiveTab('clip');
              handleVideoFileSelected(cleanedFile);
            }}
          />
        )}

        {activeTab === 'autoclip' && <AutoClipperModule />}
      </main>

      <BrandKitModal
        open={brandKitOpen}
        onClose={() => setBrandKitOpen(false)}
        brandKit={brandKit}
        onChange={setBrandKit}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={project}
        clip={selectedClip}
        captionStyle={selectedStyle}
        focalX={focalX}
        faceCurve={faceCurvesByClip[selectedClip.id]}
        activeDub={activeDub}
        activeSegments={activeSegments}
        dualSegments={dualCaptions && isShowingTranslation ? selectedClip.transcript : undefined}
        captionPosition={captionPosition}
        layoutMode={layoutMode}
        autoZoom={autoZoom}
        hookBanner={hookBanner}
        originalVolume={originalVolume}
        dubVolume={dubVolume}
        brandKit={brandKit}
        skipSilence={skipSilence}
        removeFillers={removeFillers}
        emojiPopups={emojiPopups}
        autoSplitDual={autoSplitDual}
        captionsEnabled={captionsEnabled}
        onToggleCaptionsEnabled={setCaptionsEnabled}
        onAttachVideoFile={handleAttachVideoToProject}
      />
    </div>
  );
}
