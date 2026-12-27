import React, { useState } from 'react';
import { Check, Copy, Loader2, Sparkles } from 'lucide-react';
import { ClipCandidate, SocialKit } from '../types';
import { parseApiJson } from '../utils/api';

interface SocialKitPanelProps {
  clip: ClipCandidate;
  languageName: string;
  onApplyHookBanner: (hook: string) => void;
}

export const SocialKitPanel: React.FC<SocialKitPanelProps> = ({
  clip,
  languageName,
  onApplyHookBanner,
}) => {
  const [kit, setKit] = useState<SocialKit | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleGenerate = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await fetch('/api/social-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: clip.title,
          hookLine: clip.hookLine,
          transcriptText: clip.transcript.map((s) => s.text).join(' '),
          languageName,
        }),
      });
      const data = await parseApiJson<any>(response, 'Could not generate viral kit.');
      if (!response.ok) throw new Error(data.error || 'Could not generate viral kit.');
      setKit(data as SocialKit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate social kit.');
    } finally {
      setLoading(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="space-y-3 border-t border-white/8 pt-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-white">
          Viral Title & Hashtag Kit
        </h2>
        <button
          type="button"
          disabled={loading}
          onClick={handleGenerate}
          className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/[0.12] disabled:opacity-50 transition-colors"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5733]" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-[#FF5733]" />
          )}
          {kit ? 'Regenerate' : 'Generate'}
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </p>
      )}

      {!kit && !loading && (
        <p className="text-xs text-zinc-500">
          Auto-generate YouTube Shorts, Reels & TikTok titles, top hook banners, description, and hashtags.
        </p>
      )}

      {kit && (
        <div className="space-y-3 rounded-lg border border-white/10 bg-[#111114] p-3.5 text-xs">
          {kit.hookIdeas.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-zinc-500">Click to apply as Top Hook Banner</p>
              <div className="flex flex-wrap gap-1.5">
                {kit.hookIdeas.map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onApplyHookBanner(h)}
                    className="rounded border border-white/12 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-200 hover:border-[#FF5733] hover:text-white transition-colors"
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
          )}

          {kit.titles.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-zinc-500">
                <span>Titles</span>
                <button
                  type="button"
                  onClick={() => copyText('title', kit.titles[0])}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white"
                >
                  {copiedKey === 'title' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'title' ? 'Copied' : 'Copy #1'}
                </button>
              </div>
              <ul className="space-y-1 text-zinc-200">
                {kit.titles.map((t, i) => (
                  <li key={i} className="truncate">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {kit.hashtags.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-zinc-500">
                <span>Hashtags</span>
                <button
                  type="button"
                  onClick={() => copyText('tags', kit.hashtags.join(' '))}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white"
                >
                  {copiedKey === 'tags' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'tags' ? 'Copied' : 'Copy all'}
                </button>
              </div>
              <p className="leading-relaxed text-zinc-300">{kit.hashtags.join(' ')}</p>
            </div>
          )}

          {kit.description && (
            <div className="space-y-1 border-t border-white/8 pt-2">
              <div className="flex items-center justify-between text-zinc-500">
                <span>Description</span>
                <button
                  type="button"
                  onClick={() => copyText('desc', `${kit.description}\n\n${kit.hashtags.join(' ')}`)}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white"
                >
                  {copiedKey === 'desc' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copy
                </button>
              </div>
              <p className="text-zinc-300">{kit.description}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
