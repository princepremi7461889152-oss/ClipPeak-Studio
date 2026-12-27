import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { CAPTION_CATEGORIES, CAPTION_STYLES } from '../data/captionStyles';
import { CaptionCategory, CaptionStyle } from '../types';
import { CaptionOverlay } from './CaptionRenderer';

interface CaptionGalleryProps {
  selectedStyleId: string;
  onSelectStyle: (style: CaptionStyle) => void;
  previewImageUrl?: string;
}

interface CaptionCardProps {
  style: CaptionStyle;
  sample: string;
  isSelected: boolean;
  previewImageUrl?: string;
  onSelect: () => void;
}

const CaptionPreviewCard: React.FC<CaptionCardProps> = ({
  style,
  sample,
  isSelected,
  previewImageUrl,
  onSelect,
}) => {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: '100px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={onSelect}
      style={{ contentVisibility: 'auto', containIntrinsicSize: '200px' }}
      className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5733] ${
        isSelected
          ? 'border-[#FF5733] bg-[#17171B]'
          : 'border-white/10 bg-[#111114] hover:border-white/25 hover:bg-[#151519]'
      }`}
    >
      <div className="relative flex h-36 w-full items-center justify-center overflow-hidden bg-zinc-950 px-3">
        {previewImageUrl && (
          <img
            src={previewImageUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 transition-opacity group-hover:opacity-45"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/55" />

        <div className="relative z-10 flex w-full items-center justify-center">
          <CaptionOverlay styleDef={style} text={sample} compact isPaused={!inView} />
        </div>

        {isSelected && (
          <span className="absolute top-2.5 right-2.5 z-20 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5733] text-white">
            <Check className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-zinc-100">{style.name}</p>
          <p className="truncate text-[11px] text-zinc-500">
            {style.category} <span aria-hidden="true">·</span> {style.animation.replace('-', ' ')}
          </p>
        </div>
        <span
          className={`shrink-0 text-xs font-medium ${
            isSelected ? 'text-[#FF6B4A]' : 'text-zinc-500 group-hover:text-zinc-300'
          }`}
        >
          {isSelected ? 'Active' : 'Use'}
        </span>
      </div>
    </button>
  );
};

export const CaptionGallery: React.FC<CaptionGalleryProps> = ({
  selectedStyleId,
  onSelectStyle,
  previewImageUrl,
}) => {
  const [category, setCategory] = useState<CaptionCategory>('All');
  const [search, setSearch] = useState('');
  const [customText, setCustomText] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CAPTION_STYLES.filter((s) => {
      if (category !== 'All' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.animation.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              Animated Caption Styles
            </h1>
            <p className="text-sm text-zinc-400">
              {CAPTION_STYLES.length} live animated styles — off-screen previews pause automatically for smooth scrolling.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${CAPTION_STYLES.length} styles...`}
                className="h-10 w-52 rounded-lg border border-white/10 bg-[#111114] pr-3 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
              />
            </div>

            <input
              type="text"
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder="Preview custom text (e.g. यह वायरल है)"
              className="h-10 w-full rounded-lg border border-white/10 bg-[#111114] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none sm:w-64"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CAPTION_CATEGORIES.map((cat) => {
            const count =
              cat === 'All'
                ? CAPTION_STYLES.length
                : CAPTION_STYLES.filter((s) => s.category === cat).length;
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#FF5733] text-white'
                    : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                }`}
              >
                {cat} <span className="ml-1 font-mono-num opacity-75">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span>
          Showing {filtered.length} of {CAPTION_STYLES.length} animated caption styles
        </span>
        <span className="font-mono-num">Viewport-paused GPU animations</span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#111114] px-6 py-16 text-center">
          <p className="text-sm text-zinc-300">No caption styles match &ldquo;{search}&rdquo;.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('All');
            }}
            className="mt-4 rounded-lg bg-white/[0.08] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.14] transition-colors"
          >
            Show all {CAPTION_STYLES.length} styles
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((style) => (
            <CaptionPreviewCard
              key={style.id}
              style={style}
              sample={customText.trim() || style.previewWords.join(' ')}
              isSelected={style.id === selectedStyleId}
              previewImageUrl={previewImageUrl}
              onSelect={() => onSelectStyle(style)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
