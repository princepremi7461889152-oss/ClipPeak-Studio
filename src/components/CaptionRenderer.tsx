import React from 'react';
import { CaptionStyle } from '../types';
import { detectRtlText } from '../utils/media';

interface CaptionOverlayProps {
  styleDef: CaptionStyle;
  text: string;
  progress?: number; // 0..1 within current segment
  compact?: boolean;
  isPaused?: boolean;
  isRtl?: boolean;
  className?: string;
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = React.memo(({
  styleDef,
  text,
  progress = 0.45,
  compact = false,
  isPaused = false,
  isRtl = false,
  className = '',
}) => {
  const effectiveRtl = isRtl || detectRtlText(text);
  const words = (styleDef.uppercase && !effectiveRtl ? text.toUpperCase() : text)
    .split(/\s+/)
    .filter(Boolean);
  const activeIdx = Math.min(
    Math.max(0, words.length - 1),
    Math.floor(Math.max(0, Math.min(0.99, progress)) * words.length)
  );
  const sizePx = compact ? Math.round(styleDef.fontSize * 0.66) : Math.round(styleDef.fontSize * 0.88);

  const containerStyle: React.CSSProperties = {
    fontFamily: styleDef.fontFamily,
    fontSize: `${sizePx}px`,
    fontWeight: styleDef.fontWeight,
    fontStyle: styleDef.italic ? 'italic' : 'normal',
    letterSpacing: styleDef.letterSpacing,
    lineHeight: 1.18,
    textAlign: 'center',
    ['--cap-dur' as string]: `${styleDef.durationMs}ms`,
    transform: styleDef.tiltDeg ? `rotate(${styleDef.tiltDeg}deg)` : undefined,
    backgroundColor: styleDef.backgroundColor,
    padding: styleDef.backgroundPadding ? (compact ? '4px 10px' : styleDef.backgroundPadding) : undefined,
    borderRadius: styleDef.backgroundRadius,
    border: styleDef.boxBorder,
    borderBottom: styleDef.underlineColor ? `3px solid ${styleDef.underlineColor}` : undefined,
    boxShadow: styleDef.backgroundColor ? '0 8px 24px rgba(0,0,0,0.45)' : undefined,
    backdropFilter:
      !compact && !isPaused && styleDef.backgroundColor?.includes('rgba(255,255,255')
        ? 'blur(8px)'
        : undefined,
    animationPlayState: isPaused ? 'paused' : 'running',
  };

  return (
    <div
      dir={effectiveRtl ? 'rtl' : 'ltr'}
      className={`inline-flex max-w-[92%] flex-wrap items-center justify-center gap-x-[0.26em] gap-y-[0.06em] anim-${styleDef.animation} ${className}`}
      style={containerStyle}
    >
      {words.map((word, idx) => {
        const isCurrent = compact ? idx === Math.min(1, words.length - 1) : idx === activeIdx;
        const isPast = !compact && idx < activeIdx;
        const isHighlightBox = styleDef.animation === 'highlight-box';
        const isKaraoke = styleDef.animation === 'karaoke-sweep';
        const hasGradient = Boolean(styleDef.gradientText) && !isHighlightBox;

        const wordStyle: React.CSSProperties = {
          display: 'inline-block',
          color: hasGradient
            ? 'transparent'
            : isHighlightBox && isCurrent
              ? '#09090B'
              : isKaraoke
                ? isCurrent || isPast
                  ? styleDef.highlightColor
                  : styleDef.textColor
                : styleDef.isWordByWord && isCurrent
                  ? styleDef.highlightColor
                  : styleDef.textColor,
          backgroundImage: hasGradient ? styleDef.gradientText : undefined,
          WebkitBackgroundClip: hasGradient ? 'text' : undefined,
          backgroundClip: hasGradient ? 'text' : undefined,
          backgroundColor: isHighlightBox && isCurrent ? styleDef.highlightColor : undefined,
          padding: isHighlightBox && isCurrent ? '0 0.22em' : undefined,
          borderRadius: isHighlightBox && isCurrent ? '0.16em' : undefined,
          WebkitTextStroke:
            styleDef.strokeColor && styleDef.strokeWidth
              ? `${styleDef.strokeWidth * (compact ? 0.6 : 0.85)}px ${styleDef.strokeColor}`
              : undefined,
          paintOrder: styleDef.strokeWidth ? 'stroke fill' : undefined,
          textShadow: hasGradient ? undefined : styleDef.textShadow,
          animationDelay: compact ? `${idx * 180}ms` : undefined,
          animationPlayState: isPaused ? 'paused' : 'running',
        };

        return (
          <span
            key={`${word}-${idx}`}
            style={wordStyle}
            className={
              compact &&
              (styleDef.isWordByWord ||
                styleDef.animation === 'karaoke-sweep' ||
                styleDef.animation === 'highlight-box')
                ? 'caption-word-pulse'
                : 'transition-colors duration-100'
            }
          >
            {word}
          </span>
        );
      })}
    </div>
  );
});
