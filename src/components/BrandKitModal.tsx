import React, { useRef } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import { BrandKit, WatermarkPosition } from '../types';

interface BrandKitModalProps {
  open: boolean;
  onClose: () => void;
  brandKit: BrandKit;
  onChange: (next: BrandKit) => void;
}

const ACCENT_PRESETS = ['#FF5733', '#38BDF8', '#10B981', '#F59E0B', '#EC4899', '#A855F7'];

const POSITIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

export const BrandKitModal: React.FC<BrandKitModalProps> = ({
  open,
  onClose,
  brandKit,
  onChange,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleLogoUpload = (file: File | null) => {
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...brandKit, logoDataUrl: reader.result, enabled: true });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Brand Kit & Watermark"
    >
      <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#111114] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Brand Kit & Watermark
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Auto-applied on every 9:16 preview, live feed, and exported MP4.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Close Brand Kit"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Enable Toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#09090B] px-3.5 py-2.5 text-sm">
            <span className="font-medium text-zinc-200">Show watermark on clips</span>
            <input
              type="checkbox"
              checked={brandKit.enabled}
              onChange={(e) => onChange({ ...brandKit, enabled: e.target.checked })}
              className="h-4 w-4 accent-[#FF5733]"
            />
          </label>

          {/* Handle */}
          <div className="space-y-1.5">
            <label htmlFor="brand-handle-input" className="text-xs font-medium text-zinc-300">
              Channel handle / watermark text
            </label>
            <input
              id="brand-handle-input"
              type="text"
              value={brandKit.handle}
              onChange={(e) => onChange({ ...brandKit, handle: e.target.value })}
              placeholder="@yourchannel"
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090B] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#FF5733] focus:outline-none"
            />
          </div>

          {/* Logo upload */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-zinc-300">Channel logo (PNG / JPG)</span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleLogoUpload(e.target.files?.[0] || null)}
            />
            <div className="flex items-center gap-3">
              {brandKit.logoDataUrl ? (
                <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-black/50">
                  <img
                    src={brandKit.logoDataUrl}
                    alt="Brand logo"
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-white/20 text-zinc-500">
                  <ImagePlus className="h-5 w-5" />
                </div>
              )}

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="h-9 rounded-lg border border-white/15 bg-white/[0.05] px-3 text-xs font-medium text-white hover:bg-white/[0.1] transition-colors"
              >
                {brandKit.logoDataUrl ? 'Replace Logo' : 'Upload Logo'}
              </button>

              {brandKit.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => onChange({ ...brandKit, logoDataUrl: undefined })}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-500/25 px-2.5 text-xs text-red-300 hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          {/* Corner position */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-zinc-300">Watermark position</span>
            <div className="grid grid-cols-2 gap-1.5">
              {POSITIONS.map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => onChange({ ...brandKit, position: pos.id })}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    brandKit.position === pos.id
                      ? 'border-[#FF5733] bg-[#FF5733]/12 text-white'
                      : 'border-white/8 bg-[#09090B] text-zinc-400 hover:text-white'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          {/* Opacity */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>Opacity</span>
              <span className="font-mono-num text-zinc-500">
                {Math.round(brandKit.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={Math.round(brandKit.opacity * 100)}
              onChange={(e) =>
                onChange({ ...brandKit, opacity: Number(e.target.value) / 100 })
              }
              className="w-full accent-[#FF5733]"
            />
          </div>

          {/* Hook banner brand color */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-zinc-300">Hook banner accent color</span>
            <div className="flex items-center gap-2">
              {ACCENT_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onChange({ ...brandKit, accentColor: hex })}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    brandKit.accentColor === hex
                      ? 'scale-110 border-white'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Set accent color ${hex}`}
                />
              ))}
              <input
                type="color"
                value={brandKit.accentColor}
                onChange={(e) => onChange({ ...brandKit, accentColor: e.target.value })}
                className="h-7 w-9 cursor-pointer rounded border border-white/15 bg-transparent"
                aria-label="Custom brand color"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-10 w-full rounded-lg bg-[#FF5733] text-sm font-semibold text-white hover:bg-[#FF6B4A] transition-colors"
          >
            Save & Apply Brand Kit
          </button>
        </div>
      </div>
    </div>
  );
};
