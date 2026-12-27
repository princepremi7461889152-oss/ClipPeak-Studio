import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Globe,
  Loader2,
  Mic,
  Search,
  Subtitles,
  Upload,
} from 'lucide-react';
import { DUB_VOICES, LANGUAGES } from '../data/languages';
import {
  ClipCandidate,
  DubTrack,
  LanguageOption,
  TranscriptSegment,
  VideoProject,
} from '../types';
import { parseApiJson } from '../utils/api';
import {
  base64ToBlobUrl,
  downloadTextFile,
  formatTime,
  segmentsToSrt,
  segmentsToVtt,
  triggerDownload,
} from '../utils/media';

interface DubbingStudioProps {
  project: VideoProject;
  clip: ClipCandidate;
  dubTracks: Record<string, DubTrack>;
  activeDubCode: string | null;
  onDubCreated: (dub: DubTrack) => void;
  onSelectDub: (code: string | null) => void;
  onUploadRequest: () => void;
  onSegmentsTranslated: (segments: TranscriptSegment[], languageName: string) => void;
  hasCaptionOverride?: boolean;
  onResetCaptions?: () => void;
}

const REGIONS = ['All', 'India', 'Global', 'Asia', 'Europe', 'Middle East', 'Africa', 'Americas'] as const;

export const DubbingStudio: React.FC<DubbingStudioProps> = ({
  project,
  clip,
  dubTracks,
  activeDubCode,
  onDubCreated,
  onSelectDub,
  onUploadRequest,
  onSegmentsTranslated,
  hasCaptionOverride = false,
  onResetCaptions,
}) => {
  const [region, setRegion] = useState<(typeof REGIONS)[number]>('All');
  const [search, setSearch] = useState('');
  const [selectedLang, setSelectedLang] = useState<LanguageOption>(LANGUAGES[0]); // Hindi default
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [multiSpeaker, setMultiSpeaker] = useState(false);
  const [secondaryVoice, setSecondaryVoice] = useState<string>('Puck');
  const [voiceStyle, setVoiceStyle] = useState('Natural, expressive creator voiceover');
  const [isDubbing, setIsDubbing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const filteredLanguages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LANGUAGES.filter((lang) => {
      if (region !== 'All' && lang.region !== region) return false;
      if (!q) return true;
      return (
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
      );
    });
  }, [region, search]);

  const activeDub = activeDubCode ? dubTracks[activeDubCode] || null : null;

  const handleGenerateDub = async () => {
    setError(null);
    setStatusMessage(null);
    setIsDubbing(true);
    try {
      const response = await fetch('/api/dub-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: clip.transcript,
          targetLanguageName: selectedLang.name,
          targetLanguageCode: selectedLang.code,
          voice: selectedVoice,
          secondaryVoice,
          multiSpeaker,
          style: voiceStyle,
        }),
      });
      const data = await parseApiJson<any>(response, 'Dubbing failed. Please try again.');
      if (!response.ok) {
        throw new Error(data.error || 'Dubbing failed. Please try again.');
      }

      const audioUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      const newDub: DubTrack = {
        targetLanguageCode: data.targetLanguageCode,
        targetLanguageName: data.targetLanguageName,
        voice: data.voice,
        secondaryVoice: data.secondaryVoice,
        multiSpeaker: Boolean(data.multiSpeaker),
        translatedFullText: data.translatedFullText,
        translatedSegments: data.translatedSegments,
        audioUrl,
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || 'audio/wav',
        rtl: Boolean(selectedLang.rtl),
        createdAt: Date.now(),
      };
      onDubCreated(newDub);
      setStatusMessage(
        `${selectedLang.name} ${multiSpeaker ? 'dual-speaker ' : ''}AI dub ready — switch audio in the player or download below.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI dubbing.');
    } finally {
      setIsDubbing(false);
    }
  };

  const handleTranslateOnly = async () => {
    setError(null);
    setStatusMessage(null);
    setIsTranslating(true);
    try {
      const response = await fetch('/api/translate-captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: clip.transcript,
          targetLanguageName: selectedLang.name,
          targetLanguageCode: selectedLang.code,
        }),
      });
      const data = await parseApiJson<any>(response, 'Caption translation failed.');
      if (!response.ok) {
        throw new Error(data.error || 'Caption translation failed.');
      }
      onSegmentsTranslated(data.translatedSegments, selectedLang.name);
      setStatusMessage(`Live captions updated to ${selectedLang.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to translate captions.');
    } finally {
      setIsTranslating(false);
    }
  };

  const generatedList = Object.values(dubTracks);

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            AI Video Dubbing Studio
          </h1>
          <p className="text-sm text-zinc-400">
            Translate and voiceover <span className="text-zinc-200">{project.title}</span> ({clip.title}) into {LANGUAGES.length} languages with real AI speech synthesis.
          </p>
        </div>

        <button
          type="button"
          onClick={onUploadRequest}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-4 text-sm font-medium text-white hover:bg-white/[0.1] transition-colors whitespace-nowrap"
        >
          <Upload className="h-4 w-4" />
          Upload Video to Dub
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.95fr]">
        {/* Left: 112-Language Picker */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
              <Globe className="h-4 w-4 text-[#FF5733]" />
              Select target language ({filteredLanguages.length} available)
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Hindi, Spanish, Tamil..."
                className="h-9 w-60 rounded-lg border border-white/10 bg-[#111114] pr-3 pl-9 text-xs text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {REGIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setRegion(reg)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  region === reg
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'bg-white/[0.05] text-zinc-400 hover:bg-white/[0.1] hover:text-zinc-200'
                }`}
              >
                {reg}
              </button>
            ))}
          </div>

          <div className="grid max-h-[420px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
            {filteredLanguages.map((lang) => {
              const isSelected = lang.code === selectedLang.code;
              const isDubbed = Boolean(dubTracks[lang.code]);
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setSelectedLang(lang)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[#FF5733] bg-[#FF5733]/12 text-white'
                      : 'border-white/8 bg-[#111114] text-zinc-300 hover:border-white/20 hover:bg-[#16161A]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{lang.name}</span>
                      {isDubbed && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="Dubbed" />
                      )}
                    </div>
                    <p
                      className="truncate text-xs text-zinc-500"
                      dir={lang.rtl ? 'rtl' : 'ltr'}
                    >
                      {lang.nativeName}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-num text-[10px] text-zinc-500">
                    {lang.code.split('-')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Voice Controls & Dub Output */}
        <div className="space-y-5 rounded-xl border border-white/10 bg-[#111114] p-5">
          <div className="space-y-1 border-b border-white/10 pb-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-white">
                {selectedLang.name}
              </h2>
              <span className="font-mono-num text-xs text-zinc-500">{selectedLang.code}</span>
            </div>
            <p className="text-sm text-zinc-400" dir={selectedLang.rtl ? 'rtl' : 'ltr'}>
              {selectedLang.sampleLine}
            </p>
          </div>

          {/* Voice Mode Toggle */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-300">
              Voice Mode
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/10 bg-[#09090B] p-1">
              <button
                type="button"
                onClick={() => setMultiSpeaker(false)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  !multiSpeaker
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Single Voice
              </button>
              <button
                type="button"
                onClick={() => setMultiSpeaker(true)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  multiSpeaker
                    ? 'bg-[#FF5733] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Dual Podcast (2 Voices)
              </button>
            </div>
          </div>

          {/* Voice Persona Selector */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Mic className="h-3.5 w-3.5 text-[#FF5733]" />
              {multiSpeaker ? 'Host Voice (Primary Speaker)' : 'AI Voice Persona'}
            </label>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {DUB_VOICES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVoice(v.id)}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    selectedVoice === v.id
                      ? 'border-[#FF5733] bg-[#FF5733]/12 text-white'
                      : 'border-white/8 bg-white/[0.02] text-zinc-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <p className="text-xs font-semibold">{v.label}</p>
                  <p className="truncate text-[11px] text-zinc-500">{v.tone}</p>
                </button>
              ))}
            </div>
          </div>

          {multiSpeaker && (
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Mic className="h-3.5 w-3.5 text-zinc-400" />
                Guest Voice (Alternating Speaker)
              </label>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {DUB_VOICES.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSecondaryVoice(v.id)}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      secondaryVoice === v.id
                        ? 'border-zinc-200 bg-white/[0.1] text-white'
                        : 'border-white/8 bg-white/[0.02] text-zinc-400 hover:bg-white/[0.06]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{v.label}</p>
                    <p className="truncate text-[11px] text-zinc-500">{v.tone}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Voice delivery tone */}
          <div className="space-y-1.5">
            <label htmlFor="voice-style-input" className="text-xs font-medium text-zinc-300">
              Delivery style
            </label>
            <input
              id="voice-style-input"
              type="text"
              value={voiceStyle}
              onChange={(e) => setVoiceStyle(e.target.value)}
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090B] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              disabled={isDubbing || isTranslating}
              onClick={handleGenerateDub}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#FF5733] px-4 text-sm font-semibold text-white hover:bg-[#FF6B4A] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isDubbing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Dubbing {selectedLang.name}...
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  Generate {selectedLang.name} Dub
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isDubbing || isTranslating}
              onClick={handleTranslateOnly}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-zinc-200 hover:bg-white/[0.09] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isTranslating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Subtitles className="h-4 w-4" />
              )}
              Captions Only
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              {statusMessage}
            </div>
          )}

          {/* Generated Dub Tracks List */}
          {generatedList.length > 0 && (
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Generated dub tracks ({generatedList.length})</span>
                <button
                  type="button"
                  onClick={() => onSelectDub(null)}
                  className="text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  Use original
                </button>
              </div>

              <div className="space-y-2.5">
                {generatedList.map((dub) => {
                  const isActive = activeDubCode === dub.targetLanguageCode;
                  return (
                    <div
                      key={dub.targetLanguageCode}
                      className={`space-y-2.5 rounded-lg border p-3 ${
                        isActive
                          ? 'border-[#FF5733] bg-[#FF5733]/8'
                          : 'border-white/10 bg-[#09090B]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectDub(dub.targetLanguageCode)}
                          className="text-left"
                        >
                          <p className="text-sm font-medium text-white">
                            {dub.targetLanguageName}{' '}
                            <span className="text-xs font-normal text-zinc-500">
                              ·{' '}
                              {dub.multiSpeaker && dub.secondaryVoice
                                ? `${dub.voice} + ${dub.secondaryVoice} (Podcast)`
                                : dub.voice}
                            </span>
                          </p>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              triggerDownload(
                                dub.audioUrl,
                                `${clip.title.replace(/\s+/g, '_')}_${dub.targetLanguageCode}.wav`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded bg-white/[0.08] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.15] transition-colors"
                          >
                            <Download className="h-3 w-3" />
                            WAV
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                segmentsToSrt(dub.translatedSegments),
                                `${clip.title.replace(/\s+/g, '_')}_${dub.targetLanguageCode}.srt`
                              )
                            }
                            className="rounded bg-white/[0.08] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.15] transition-colors"
                          >
                            SRT
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                segmentsToVtt(dub.translatedSegments),
                                `${clip.title.replace(/\s+/g, '_')}_${dub.targetLanguageCode}.vtt`,
                                'text/vtt;charset=utf-8'
                              )
                            }
                            className="rounded bg-white/[0.08] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.15] transition-colors"
                          >
                            VTT
                          </button>
                        </div>
                      </div>

                      <audio controls src={dub.audioUrl} className="h-9 w-full" />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hasCaptionOverride && onResetCaptions && (
            <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#09090B] px-3 py-2 text-xs">
              <span className="text-zinc-400">Live captions are translated</span>
              <button
                type="button"
                onClick={() => {
                  onResetCaptions();
                  setStatusMessage('Captions reset to original transcript.');
                }}
                className="font-medium text-[#FF6B4A] hover:text-[#FF8A65] transition-colors"
              >
                Reset to original
              </button>
            </div>
          )}

          {/* Active Dub Translated Script */}
          {activeDub && (
            <div className="space-y-2 border-t border-white/10 pt-4">
              <p className="text-xs font-medium text-zinc-300">
                Translated lines — {activeDub.targetLanguageName}
              </p>
              <div
                className="max-h-40 space-y-1.5 overflow-y-auto pr-1"
                dir={activeDub.rtl ? 'rtl' : 'ltr'}
              >
                {activeDub.translatedSegments.map((seg, idx) => (
                  <div
                    key={idx}
                    className="flex gap-3 border-b border-white/5 pb-1.5 text-xs last:border-b-0"
                  >
                    <span className="shrink-0 font-mono-num text-zinc-500" dir="ltr">
                      {formatTime(seg.start)}
                    </span>
                    <span className="text-zinc-200">{seg.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
