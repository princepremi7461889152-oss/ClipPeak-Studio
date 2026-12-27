import { CaptionAnimationId, CaptionCategory, CaptionStyle } from '../types';

export const CAPTION_CATEGORIES: CaptionCategory[] = [
  'All',
  'Viral Bold',
  'Kinetic Motion',
  'Neon & Glow',
  'Editorial',
  'Comic & Retro',
  'Luxe & Fashion',
  '3D & Glitch',
  'Karaoke Fill',
  'Gaming & Stream',
  'Podcast & Reels',
];

interface StyleSeed {
  name: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic?: boolean;
  uppercase?: boolean;
  letterSpacing?: string;
  textColor: string;
  highlightColor: string;
  strokeColor?: string;
  strokeWidth?: number;
  backgroundColor?: string;
  backgroundPadding?: string;
  backgroundRadius?: string;
  boxBorder?: string;
  textShadow?: string;
  animation: CaptionAnimationId;
  durationMs: number;
  underlineColor?: string;
  gradientText?: string;
  tiltDeg?: number;
  isWordByWord?: boolean;
  position?: 'bottom' | 'center' | 'top';
  previewWords?: [string, string, string];
}

function buildCategory(
  category: Exclude<CaptionCategory, 'All'>,
  prefix: string,
  seeds: StyleSeed[]
): CaptionStyle[] {
  return seeds.map((s, idx) => ({
    id: `${prefix}-${idx + 1}`,
    name: s.name,
    category,
    fontFamily: s.fontFamily,
    fontSize: s.fontSize,
    fontWeight: s.fontWeight,
    italic: s.italic,
    uppercase: s.uppercase,
    letterSpacing: s.letterSpacing ?? '0.02em',
    textColor: s.textColor,
    highlightColor: s.highlightColor,
    strokeColor: s.strokeColor,
    strokeWidth: s.strokeWidth,
    backgroundColor: s.backgroundColor,
    backgroundPadding: s.backgroundPadding,
    backgroundRadius: s.backgroundRadius,
    boxBorder: s.boxBorder,
    textShadow: s.textShadow,
    animation: s.animation,
    durationMs: s.durationMs,
    underlineColor: s.underlineColor,
    gradientText: s.gradientText,
    tiltDeg: s.tiltDeg,
    isWordByWord: s.isWordByWord,
    position: s.position ?? 'bottom',
    previewWords: s.previewWords ?? ['WATCH', 'THIS', 'PEAK'],
  }));
}

const F_ANTON = '"Anton", "Impact", sans-serif';
const F_BEBAS = '"Bebas Neue", "Oswald", sans-serif';
const F_OSWALD = '"Oswald", sans-serif';
const F_BRICOLAGE = '"Bricolage Grotesque", sans-serif';
const F_SYNE = '"Syne", sans-serif';
const F_PLAYFAIR = '"Playfair Display", Georgia, serif';
const F_MARKER = '"Permanent Marker", cursive';
const F_CAVEAT = '"Caveat", cursive';
const F_DM = '"DM Sans", sans-serif';
const F_MONO = '"JetBrains Mono", monospace';
const F_DEVA = '"Noto Sans Devanagari", "DM Sans", sans-serif';

export const CAPTION_STYLES: CaptionStyle[] = [
  // 1. Viral Bold (14)
  ...buildCategory('Viral Bold', 'viral', [
    { name: 'Creator Pop Yellow', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FFE600', strokeColor: '#000000', strokeWidth: 2, textShadow: '0 4px 12px rgba(0,0,0,0.9)', animation: 'pop-bounce', durationMs: 1100, isWordByWord: true },
    { name: 'Punchline Vermilion', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', strokeColor: '#09090B', strokeWidth: 1.5, textShadow: '0 5px 14px rgba(0,0,0,0.85)', animation: 'slam-in', durationMs: 1000, isWordByWord: true },
    { name: 'Mint Impact Box', fontFamily: F_ANTON, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#09090B', highlightColor: '#09090B', backgroundColor: '#4ADE80', backgroundPadding: '4px 14px', backgroundRadius: '6px', animation: 'zoom-pulse', durationMs: 1200, previewWords: ['BIG', 'VIRAL', 'HOOK'] },
    { name: 'Hormozi Classic', fontFamily: F_ANTON, fontSize: 33, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#22C55E', strokeColor: '#000000', strokeWidth: 2, textShadow: '0 6px 0 #000000', animation: 'pop-bounce', durationMs: 950, isWordByWord: true, previewWords: ['STOP', 'SCROLLING', 'NOW'] },
    { name: 'Amber Slam', fontFamily: F_OSWALD, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FEF3C7', highlightColor: '#F59E0B', backgroundColor: 'rgba(9,9,11,0.82)', backgroundPadding: '5px 14px', backgroundRadius: '8px', animation: 'slam-in', durationMs: 1050 },
    { name: 'Electric Lime Punch', fontFamily: F_SYNE, fontSize: 27, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#BEF264', strokeColor: '#000000', strokeWidth: 1.5, animation: 'elastic-drop', durationMs: 1250 },
    { name: 'Hard Shadow White', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', textShadow: '4px 4px 0 #000000', animation: 'rotate-snap', durationMs: 1150, isWordByWord: true },
    { name: 'Coral Sticker Block', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FFE600', backgroundColor: '#EA580C', backgroundPadding: '4px 12px', backgroundRadius: '6px', tiltDeg: -2, animation: 'pop-bounce', durationMs: 1100 },
    { name: 'Blackout Tape', fontFamily: F_OSWALD, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#F4F4F5', highlightColor: '#FF6B4A', backgroundColor: '#09090B', backgroundPadding: '5px 14px', backgroundRadius: '2px', boxBorder: '1px solid rgba(255,255,255,0.2)', animation: 'slide-left', durationMs: 1150 },
    { name: 'Ice Blue Headline', fontFamily: F_BEBAS, fontSize: 37, fontWeight: 700, uppercase: true, textColor: '#E0F2FE', highlightColor: '#38BDF8', strokeColor: '#082F49', strokeWidth: 1.5, animation: 'heartbeat', durationMs: 1300 },
    { name: 'Hot Rose Reel', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FB7185', textShadow: '0 4px 16px rgba(244,63,94,0.45)', animation: 'zoom-pulse', durationMs: 1050, isWordByWord: true },
    { name: 'Volt Underbar', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', underlineColor: '#FACC15', textShadow: '0 3px 10px rgba(0,0,0,0.85)', animation: 'slide-up', durationMs: 1000 },
    { name: 'Devanagari Bold Pop', fontFamily: F_DEVA, fontSize: 28, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FACC15', strokeColor: '#000000', strokeWidth: 1.2, textShadow: '0 4px 12px rgba(0,0,0,0.9)', animation: 'pop-bounce', durationMs: 1200, previewWords: ['यह', 'वायरल', 'मोमेंट'] },
    { name: 'Double Drop Punch', fontFamily: F_ANTON, fontSize: 33, fontWeight: 700, uppercase: true, textColor: '#FEF08A', highlightColor: '#FFFFFF', textShadow: '3px 3px 0 #DC2626, 6px 6px 0 #000000', animation: 'shake-impact', durationMs: 1300, isWordByWord: true },
  ]),

  // 2. Kinetic Motion (14)
  ...buildCategory('Kinetic Motion', 'kinetic', [
    { name: 'Rise Up Clean', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FF784F', textShadow: '0 3px 12px rgba(0,0,0,0.75)', animation: 'slide-up', durationMs: 1100, previewWords: ['Rise', 'Above', 'Noise'] },
    { name: 'Whip Pan Left', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#F59E0B', textShadow: '0 3px 10px rgba(0,0,0,0.85)', animation: 'slide-left', durationMs: 950 },
    { name: 'Whip Pan Right', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#F4F4F5', highlightColor: '#38BDF8', textShadow: '0 3px 10px rgba(0,0,0,0.85)', animation: 'slide-right', durationMs: 950 },
    { name: 'Elastic Gravity', fontFamily: F_BRICOLAGE, fontSize: 29, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#4ADE80', strokeColor: '#000000', strokeWidth: 1, animation: 'elastic-drop', durationMs: 1350, previewWords: ['Drop', 'The', 'Beat'] },
    { name: 'Wave Float', fontFamily: F_SYNE, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FDE047', textShadow: '0 4px 12px rgba(0,0,0,0.8)', animation: 'wave-float', durationMs: 1800 },
    { name: 'Typewriter Cut', fontFamily: F_MONO, fontSize: 23, fontWeight: 600, textColor: '#F4F4F5', highlightColor: '#FF5733', backgroundColor: 'rgba(9,9,11,0.75)', backgroundPadding: '5px 12px', backgroundRadius: '6px', animation: 'typewriter', durationMs: 1900, previewWords: ['Type', 'Every', 'Word'] },
    { name: 'Focus Blur Pull', fontFamily: F_BRICOLAGE, fontSize: 29, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FDBA74', textShadow: '0 4px 14px rgba(0,0,0,0.7)', animation: 'blur-focus', durationMs: 1400, previewWords: ['Clear', 'Sharp', 'Focus'] },
    { name: 'Skew Speed Dash', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, italic: true, textColor: '#FFFFFF', highlightColor: '#F97316', strokeColor: '#000000', strokeWidth: 1.2, animation: 'skew-dash', durationMs: 1100 },
    { name: 'Pendulum Swing', fontFamily: F_CAVEAT, fontSize: 36, fontWeight: 700, textColor: '#FEF08A', highlightColor: '#FFFFFF', textShadow: '0 3px 10px rgba(0,0,0,0.85)', animation: 'swing-pendulum', durationMs: 1650, previewWords: ['Keep', 'Moving', 'Up'] },
    { name: 'Pulse Heartbeat', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FB7185', textShadow: '0 4px 12px rgba(0,0,0,0.85)', animation: 'heartbeat', durationMs: 1200 },
    { name: 'Letter Breathe', fontFamily: F_SYNE, fontSize: 24, fontWeight: 700, uppercase: true, letterSpacing: '0.14em', textColor: '#F4F4F5', highlightColor: '#FFFFFF', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'track-breathe', durationMs: 2100 },
    { name: 'Snap Rotate', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#38BDF8', strokeColor: '#000000', strokeWidth: 1.5, animation: 'rotate-snap', durationMs: 1150 },
    { name: 'Gentle Mist Fade', fontFamily: F_DM, fontSize: 27, fontWeight: 600, textColor: '#F4F4F5', highlightColor: '#FF784F', textShadow: '0 2px 10px rgba(0,0,0,0.8)', animation: 'fade-rise', durationMs: 1500, previewWords: ['Smooth', 'Story', 'Flow'] },
    { name: 'Devanagari Wave', fontFamily: F_DEVA, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FB923C', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'wave-float', durationMs: 1750, previewWords: ['सुनो', 'ये', 'कहानी'] },
  ]),

  // 3. Neon & Glow (14)
  ...buildCategory('Neon & Glow', 'neon', [
    { name: 'Amber Halo', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFBEB', highlightColor: '#FBBF24', textShadow: '0 0 10px #F59E0B, 0 0 24px rgba(245,158,11,0.65)', animation: 'glow-pulse', durationMs: 1500 },
    { name: 'Crimson Laser', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFF1F2', highlightColor: '#FB7185', textShadow: '0 0 12px #E11D48, 0 0 26px rgba(225,29,72,0.7)', animation: 'glow-pulse', durationMs: 1300 },
    { name: 'Emerald Tube', fontFamily: F_SYNE, fontSize: 27, fontWeight: 800, uppercase: true, textColor: '#ECFDF5', highlightColor: '#34D399', textShadow: '0 0 10px #10B981, 0 0 22px rgba(16,185,129,0.7)', animation: 'zoom-pulse', durationMs: 1400 },
    { name: 'Electric Sky', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#F0F9FF', highlightColor: '#38BDF8', textShadow: '0 0 12px #0284C7, 0 0 26px rgba(56,189,248,0.75)', animation: 'pop-bounce', durationMs: 1200 },
    { name: 'Sunset Flame', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', gradientText: 'linear-gradient(90deg, #FACC15, #F97316, #EF4444)', textShadow: '0 0 16px rgba(249,115,22,0.55)', animation: 'shimmer-sweep', durationMs: 1700 },
    { name: 'Plasma Mint', fontFamily: F_OSWALD, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#5EEAD4', gradientText: 'linear-gradient(90deg, #99F6E4, #2DD4BF, #0EA5E9)', textShadow: '0 0 14px rgba(45,212,191,0.5)', animation: 'wave-float', durationMs: 1650 },
    { name: 'Warm Tungsten', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, textColor: '#FFF7ED', highlightColor: '#FDBA74', textShadow: '0 0 12px rgba(251,146,60,0.8), 0 2px 8px rgba(0,0,0,0.9)', animation: 'fade-rise', durationMs: 1550 },
    { name: 'Frost Glow', fontFamily: F_SYNE, fontSize: 25, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#E0F2FE', textShadow: '0 0 14px rgba(255,255,255,0.75)', animation: 'blur-focus', durationMs: 1450 },
    { name: 'Border Sign Neon', fontFamily: F_MONO, fontSize: 23, fontWeight: 600, uppercase: true, textColor: '#FEF08A', highlightColor: '#FACC15', backgroundColor: 'rgba(9,9,11,0.65)', backgroundPadding: '6px 14px', backgroundRadius: '6px', boxBorder: '1px solid #FACC15', textShadow: '0 0 10px rgba(250,204,21,0.75)', animation: 'glow-pulse', durationMs: 1350 },
    { name: 'Ruby Night Box', fontFamily: F_BEBAS, fontSize: 34, fontWeight: 700, uppercase: true, textColor: '#FFE4E6', highlightColor: '#F43F5E', backgroundColor: 'rgba(136,19,55,0.45)', backgroundPadding: '4px 14px', backgroundRadius: '6px', boxBorder: '1px solid rgba(251,113,133,0.6)', textShadow: '0 0 10px rgba(244,63,94,0.8)', animation: 'heartbeat', durationMs: 1300 },
    { name: 'Coral Spark', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF6B4A', textShadow: '0 0 12px rgba(255,87,51,0.9), 0 0 24px rgba(255,87,51,0.5)', animation: 'slam-in', durationMs: 1100 },
    { name: 'Gold Marquee', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FEF9C3', highlightColor: '#EAB308', textShadow: '0 0 12px rgba(234,179,8,0.85), 0 4px 10px rgba(0,0,0,0.9)', animation: 'track-breathe', durationMs: 1900 },
    { name: 'Horizon Aurora', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#86EFAC', gradientText: 'linear-gradient(90deg, #FDE68A, #86EFAC, #38BDF8)', textShadow: '0 0 14px rgba(56,189,248,0.4)', animation: 'slide-up', durationMs: 1300 },
    { name: 'Signal Pulse', fontFamily: F_MONO, fontSize: 24, fontWeight: 600, uppercase: true, textColor: '#FFEDD5', highlightColor: '#FB923C', textShadow: '0 0 10px rgba(249,115,22,0.85)', animation: 'typewriter', durationMs: 1850 },
  ]),

  // 4. Editorial (14)
  ...buildCategory('Editorial', 'editorial', [
    { name: 'Cinema Serif Clean', fontFamily: F_PLAYFAIR, fontSize: 28, fontWeight: 600, textColor: '#F4F4F5', highlightColor: '#FDE68A', textShadow: '0 2px 10px rgba(0,0,0,0.85)', animation: 'fade-rise', durationMs: 1600, previewWords: ['Cinema', 'Tells', 'Truth'] },
    { name: 'Italic Storyline', fontFamily: F_PLAYFAIR, fontSize: 29, fontWeight: 600, italic: true, textColor: '#FFFFFF', highlightColor: '#FF8A65', textShadow: '0 3px 12px rgba(0,0,0,0.9)', animation: 'blur-focus', durationMs: 1550, previewWords: ['One', 'Quiet', 'Line'] },
    { name: 'Broadcast Lower Bar', fontFamily: F_DM, fontSize: 23, fontWeight: 600, textColor: '#FFFFFF', highlightColor: '#FF5733', backgroundColor: 'rgba(15,23,42,0.88)', backgroundPadding: '7px 16px', backgroundRadius: '4px', animation: 'slide-left', durationMs: 1350, previewWords: ['Breaking', 'Peak', 'Insight'] },
    { name: 'Warm Paper Strip', fontFamily: F_DM, fontSize: 23, fontWeight: 700, textColor: '#18181B', highlightColor: '#EA580C', backgroundColor: '#F5F5F4', backgroundPadding: '6px 14px', backgroundRadius: '4px', animation: 'slide-up', durationMs: 1200, previewWords: ['Sharp', 'Editorial', 'Cut'] },
    { name: 'Frosted Glass Plate', fontFamily: F_BRICOLAGE, fontSize: 25, fontWeight: 600, textColor: '#FFFFFF', highlightColor: '#FACC15', backgroundColor: 'rgba(255,255,255,0.14)', backgroundPadding: '7px 16px', backgroundRadius: '10px', boxBorder: '1px solid rgba(255,255,255,0.22)', animation: 'fade-rise', durationMs: 1450 },
    { name: 'Documentary Subtle', fontFamily: F_DM, fontSize: 24, fontWeight: 500, textColor: '#F4F4F5', highlightColor: '#FFFFFF', textShadow: '0 2px 6px rgba(0,0,0,0.95)', animation: 'fade-rise', durationMs: 1900, previewWords: ['Every', 'Detail', 'Matters'] },
    { name: 'Hairline Rule Top', fontFamily: F_OSWALD, fontSize: 27, fontWeight: 500, uppercase: true, letterSpacing: '0.08em', textColor: '#FFFFFF', highlightColor: '#FF784F', underlineColor: 'rgba(255,255,255,0.55)', animation: 'track-breathe', durationMs: 1950 },
    { name: 'Magazine Cover', fontFamily: F_PLAYFAIR, fontSize: 31, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FACC15', textShadow: '0 4px 16px rgba(0,0,0,0.85)', animation: 'zoom-pulse', durationMs: 1700, previewWords: ['The', 'New', 'Era'] },
    { name: 'Minimal Mono Sub', fontFamily: F_MONO, fontSize: 21, fontWeight: 500, textColor: '#E4E4E7', highlightColor: '#FF5733', backgroundColor: 'rgba(9,9,11,0.72)', backgroundPadding: '5px 12px', backgroundRadius: '4px', animation: 'typewriter', durationMs: 1850 },
    { name: 'News Desk Ticker', fontFamily: F_DM, fontSize: 22, fontWeight: 700, uppercase: true, letterSpacing: '0.06em', textColor: '#FFFFFF', highlightColor: '#FACC15', backgroundColor: '#B91C1C', backgroundPadding: '5px 14px', backgroundRadius: '2px', animation: 'slide-right', durationMs: 1200 },
    { name: 'Slate Caption Box', fontFamily: F_BRICOLAGE, fontSize: 24, fontWeight: 600, textColor: '#F4F4F5', highlightColor: '#38BDF8', backgroundColor: 'rgba(24,24,27,0.9)', backgroundPadding: '6px 14px', backgroundRadius: '6px', boxBorder: '1px solid rgba(255,255,255,0.1)', animation: 'slide-up', durationMs: 1300 },
    { name: 'Quiet Serif Drop', fontFamily: F_PLAYFAIR, fontSize: 28, fontWeight: 600, textColor: '#FAFAF9', highlightColor: '#FDBA74', textShadow: '0 3px 12px rgba(0,0,0,0.8)', animation: 'elastic-drop', durationMs: 1600 },
    { name: 'Studio Slate Label', fontFamily: F_OSWALD, fontSize: 26, fontWeight: 600, uppercase: true, letterSpacing: '0.06em', textColor: '#09090B', highlightColor: '#FF5733', backgroundColor: '#FACC15', backgroundPadding: '5px 14px', backgroundRadius: '2px', animation: 'skew-dash', durationMs: 1200 },
    { name: 'Hindi Editorial', fontFamily: F_DEVA, fontSize: 24, fontWeight: 600, textColor: '#FFFFFF', highlightColor: '#FDE047', backgroundColor: 'rgba(9,9,11,0.72)', backgroundPadding: '6px 14px', backgroundRadius: '6px', animation: 'fade-rise', durationMs: 1500, previewWords: ['सरल', 'साफ़', 'कैप्शन'] },
  ]),

  // 5. Comic & Retro (13)
  ...buildCategory('Comic & Retro', 'retro', [
    { name: 'Comic Pow Yellow', fontFamily: F_MARKER, fontSize: 27, fontWeight: 700, uppercase: true, textColor: '#FACC15', highlightColor: '#FFFFFF', strokeColor: '#000000', strokeWidth: 2, textShadow: '3px 3px 0 #000000', tiltDeg: -3, animation: 'pop-bounce', durationMs: 1050, previewWords: ['BOOM', 'NEXT', 'CLIP'] },
    { name: 'Hand Marker White', fontFamily: F_MARKER, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FB923C', textShadow: '2px 2px 0 #09090B', tiltDeg: 2, animation: 'swing-pendulum', durationMs: 1450 },
    { name: 'Brush Script Note', fontFamily: F_CAVEAT, fontSize: 38, fontWeight: 700, textColor: '#FEF9C3', highlightColor: '#F97316', textShadow: '0 3px 10px rgba(0,0,0,0.85)', animation: 'wave-float', durationMs: 1550, previewWords: ['Real', 'Vibe', 'Only'] },
    { name: 'Retro Tape Orange', fontFamily: F_BEBAS, fontSize: 34, fontWeight: 700, uppercase: true, textColor: '#FFF7ED', highlightColor: '#09090B', backgroundColor: '#F97316', backgroundPadding: '4px 14px', backgroundRadius: '3px', boxBorder: '2px solid #09090B', textShadow: '2px 2px 0 #09090B', tiltDeg: -1, animation: 'slam-in', durationMs: 1100 },
    { name: 'VHS Timestamp', fontFamily: F_MONO, fontSize: 22, fontWeight: 600, uppercase: true, textColor: '#E4E4E7', highlightColor: '#4ADE80', textShadow: '2px 0 0 rgba(239,68,68,0.85), -2px 0 0 rgba(56,189,248,0.85)', animation: 'glitch-rgb', durationMs: 1400, previewWords: ['REC', 'PLAY', '00:42'] },
    { name: 'Arcade Green', fontFamily: F_MONO, fontSize: 23, fontWeight: 700, uppercase: true, textColor: '#4ADE80', highlightColor: '#FACC15', backgroundColor: '#052E16', backgroundPadding: '5px 12px', backgroundRadius: '2px', boxBorder: '2px solid #4ADE80', animation: 'typewriter', durationMs: 1600 },
    { name: 'Zine Cutout', fontFamily: F_ANTON, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#18181B', highlightColor: '#EF4444', backgroundColor: '#FEF08A', backgroundPadding: '4px 12px', backgroundRadius: '0px', boxBorder: '2px solid #18181B', tiltDeg: 2, animation: 'rotate-snap', durationMs: 1200 },
    { name: 'Vintage Crimson', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FEE2E2', highlightColor: '#FDE047', textShadow: '3px 3px 0 #7F1D1D, 5px 5px 0 #000000', animation: 'elastic-drop', durationMs: 1300 },
    { name: 'Polaroid Ink', fontFamily: F_CAVEAT, fontSize: 35, fontWeight: 700, textColor: '#18181B', highlightColor: '#EA580C', backgroundColor: '#FAFAF9', backgroundPadding: '4px 14px', backgroundRadius: '3px', tiltDeg: -2, animation: 'fade-rise', durationMs: 1500 },
    { name: 'Sticker Smash', fontFamily: F_MARKER, fontSize: 26, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#4ADE80', backgroundColor: '#18181B', backgroundPadding: '5px 12px', backgroundRadius: '8px', boxBorder: '2px solid #FFFFFF', tiltDeg: -2, animation: 'shake-impact', durationMs: 1250 },
    { name: 'Cassette Amber', fontFamily: F_MONO, fontSize: 22, fontWeight: 600, uppercase: true, textColor: '#FDE68A', highlightColor: '#FB923C', backgroundColor: 'rgba(28,25,23,0.9)', backgroundPadding: '5px 12px', backgroundRadius: '4px', boxBorder: '1px solid #D97706', animation: 'slide-left', durationMs: 1300 },
    { name: 'Sunset 80s Grid', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, italic: true, textColor: '#FFFFFF', highlightColor: '#FACC15', gradientText: 'linear-gradient(180deg, #FEF08A 0%, #F97316 55%, #DC2626 100%)', textShadow: '0 3px 0 #450A0A', animation: 'skew-dash', durationMs: 1250 },
    { name: 'Halftone Pop', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#38BDF8', highlightColor: '#FACC15', strokeColor: '#000000', strokeWidth: 2, textShadow: '4px 4px 0 #09090B', animation: 'heartbeat', durationMs: 1150 },
  ]),

  // 6. Luxe & Fashion (13)
  ...buildCategory('Luxe & Fashion', 'luxe', [
    { name: 'Champagne Foil', fontFamily: F_PLAYFAIR, fontSize: 29, fontWeight: 700, textColor: '#FEF3C7', highlightColor: '#FFFFFF', gradientText: 'linear-gradient(90deg, #FDE68A, #FFFFFF, #D97706, #FEF3C7)', textShadow: '0 3px 14px rgba(0,0,0,0.8)', animation: 'shimmer-sweep', durationMs: 2100, previewWords: ['Pure', 'Gold', 'Cut'] },
    { name: 'Runway Tracked', fontFamily: F_SYNE, fontSize: 23, fontWeight: 700, uppercase: true, letterSpacing: '0.2em', textColor: '#FFFFFF', highlightColor: '#E4E4E7', textShadow: '0 2px 12px rgba(0,0,0,0.85)', animation: 'track-breathe', durationMs: 2200, previewWords: ['ATELIER', 'CUT', '2027'] },
    { name: 'Velvet Ivory', fontFamily: F_PLAYFAIR, fontSize: 30, fontWeight: 600, italic: true, textColor: '#FAFAF9', highlightColor: '#F59E0B', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'fade-rise', durationMs: 1750 },
    { name: 'Obsidian Frame', fontFamily: F_OSWALD, fontSize: 26, fontWeight: 500, uppercase: true, letterSpacing: '0.14em', textColor: '#FEF9C3', highlightColor: '#FFFFFF', backgroundColor: 'rgba(9,9,11,0.85)', backgroundPadding: '7px 18px', backgroundRadius: '2px', boxBorder: '1px solid rgba(250,204,21,0.5)', animation: 'blur-focus', durationMs: 1700 },
    { name: 'Silver Satin', fontFamily: F_SYNE, fontSize: 25, fontWeight: 700, uppercase: true, letterSpacing: '0.1em', textColor: '#E4E4E7', highlightColor: '#FFFFFF', gradientText: 'linear-gradient(90deg, #A1A1AA, #FFFFFF, #71717A, #FFFFFF)', animation: 'shimmer-sweep', durationMs: 2000 },
    { name: 'Rosewood Serif', fontFamily: F_PLAYFAIR, fontSize: 29, fontWeight: 600, textColor: '#FFE4E6', highlightColor: '#FB7185', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'slide-up', durationMs: 1650 },
    { name: 'Editorial Vogue', fontFamily: F_PLAYFAIR, fontSize: 34, fontWeight: 700, uppercase: true, letterSpacing: '0.06em', textColor: '#FFFFFF', highlightColor: '#FDE68A', textShadow: '0 4px 16px rgba(0,0,0,0.85)', animation: 'zoom-pulse', durationMs: 1850 },
    { name: 'Pearl Underline', fontFamily: F_BRICOLAGE, fontSize: 25, fontWeight: 600, letterSpacing: '0.08em', uppercase: true, textColor: '#FFFFFF', highlightColor: '#FDE68A', underlineColor: '#FDE68A', animation: 'fade-rise', durationMs: 1700 },
    { name: 'Bronze Shimmer', fontFamily: F_BEBAS, fontSize: 34, fontWeight: 700, uppercase: true, letterSpacing: '0.1em', textColor: '#FFEDD5', highlightColor: '#F59E0B', gradientText: 'linear-gradient(90deg, #FED7AA, #C2410C, #FFEDD5)', animation: 'shimmer-sweep', durationMs: 1950 },
    { name: 'Noir Minimalist', fontFamily: F_DM, fontSize: 22, fontWeight: 600, uppercase: true, letterSpacing: '0.22em', textColor: '#F4F4F5', highlightColor: '#FF5733', animation: 'track-breathe', durationMs: 2300 },
    { name: 'Gallery Caption', fontFamily: F_PLAYFAIR, fontSize: 26, fontWeight: 600, textColor: '#09090B', highlightColor: '#B45309', backgroundColor: 'rgba(250,250,249,0.94)', backgroundPadding: '6px 16px', backgroundRadius: '2px', animation: 'slide-up', durationMs: 1550 },
    { name: 'Gilded Italic', fontFamily: F_PLAYFAIR, fontSize: 30, fontWeight: 700, italic: true, textColor: '#FDE68A', highlightColor: '#FFFFFF', textShadow: '0 2px 14px rgba(217,119,6,0.45)', animation: 'glow-pulse', durationMs: 1850 },
    { name: 'Silk Sway', fontFamily: F_CAVEAT, fontSize: 36, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FDE68A', textShadow: '0 3px 12px rgba(0,0,0,0.8)', animation: 'swing-pendulum', durationMs: 1900 },
  ]),

  // 7. 3D & Glitch (13)
  ...buildCategory('3D & Glitch', 'fx3d', [
    { name: 'RGB Split Glitch', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', textShadow: '3px 0 0 #EF4444, -3px 0 0 #0EA5E9', animation: 'glitch-rgb', durationMs: 1150, previewWords: ['SYNC', 'DROP', 'NOW'] },
    { name: 'Card Flip Horizontal', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', textShadow: '0 4px 12px rgba(0,0,0,0.85)', animation: 'flip-y', durationMs: 1450 },
    { name: 'Flip Tile Vertical', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#F4F4F5', highlightColor: '#38BDF8', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '5px 14px', backgroundRadius: '6px', animation: 'flip-x', durationMs: 1400 },
    { name: 'Earthquake Punch', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#F97316', strokeColor: '#000000', strokeWidth: 2, animation: 'shake-impact', durationMs: 1100 },
    { name: 'Extrude 3D Block', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FACC15', highlightColor: '#FFFFFF', textShadow: '1px 1px 0 #B45309, 2px 2px 0 #92400E, 3px 3px 0 #78350F, 5px 5px 10px rgba(0,0,0,0.85)', animation: 'pop-bounce', durationMs: 1200 },
    { name: 'Chromatic Skew', fontFamily: F_SYNE, fontSize: 26, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#22D3EE', textShadow: '2px 2px 0 #F43F5E, -2px -2px 0 #06B6D4', animation: 'skew-dash', durationMs: 1250 },
    { name: 'Depth White Slab', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#4ADE80', textShadow: '1px 1px 0 #52525B, 2px 2px 0 #3F3F46, 3px 3px 0 #27272A, 4px 4px 12px #000000', animation: 'elastic-drop', durationMs: 1300 },
    { name: 'Signal Jitter', fontFamily: F_MONO, fontSize: 23, fontWeight: 700, uppercase: true, textColor: '#F4F4F5', highlightColor: '#FB7185', textShadow: '2px 0 0 #E11D48, -2px 0 0 #22C55E', animation: 'glitch-rgb', durationMs: 950 },
    { name: 'Spin Card Gold', fontFamily: F_ANTON, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#FEF08A', highlightColor: '#FFFFFF', backgroundColor: '#18181B', backgroundPadding: '5px 14px', backgroundRadius: '6px', boxBorder: '1px solid #FACC15', animation: 'flip-y', durationMs: 1650 },
    { name: 'Isometric Coral', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', textShadow: '2px 2px 0 #EA580C, 4px 4px 0 #9A3412, 6px 6px 12px rgba(0,0,0,0.85)', animation: 'slam-in', durationMs: 1150 },
    { name: 'Strobe Focus Cut', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', animation: 'blur-focus', durationMs: 950 },
    { name: 'Recoil Rotate', fontFamily: F_BEBAS, fontSize: 35, fontWeight: 700, uppercase: true, textColor: '#E0F2FE', highlightColor: '#38BDF8', textShadow: '3px 3px 0 #0C4A6E', animation: 'rotate-snap', durationMs: 1100 },
    { name: 'Turbo Matrix', fontFamily: F_MONO, fontSize: 22, fontWeight: 700, uppercase: true, textColor: '#86EFAC', highlightColor: '#FFFFFF', textShadow: '0 0 12px rgba(74,222,128,0.8)', animation: 'flip-x', durationMs: 1250 },
  ]),

  // 8. Karaoke Fill (13)
  ...buildCategory('Karaoke Fill', 'karaoke', [
    { name: 'Karaoke Gold Sweep', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.45)', highlightColor: '#FACC15', textShadow: '0 3px 10px rgba(0,0,0,0.9)', animation: 'karaoke-sweep', durationMs: 1600, isWordByWord: true },
    { name: 'Active Box Orange', fontFamily: F_BRICOLAGE, fontSize: 27, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', backgroundColor: 'rgba(9,9,11,0.72)', backgroundPadding: '5px 12px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1500, isWordByWord: true },
    { name: 'Active Box Lime', fontFamily: F_OSWALD, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#4ADE80', backgroundColor: 'rgba(9,9,11,0.72)', backgroundPadding: '4px 12px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1450, isWordByWord: true },
    { name: 'Active Box Sky', fontFamily: F_BEBAS, fontSize: 34, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#38BDF8', backgroundColor: 'rgba(9,9,11,0.72)', backgroundPadding: '4px 12px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1450, isWordByWord: true },
    { name: 'Word Highlight Mint', fontFamily: F_SYNE, fontSize: 25, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.5)', highlightColor: '#34D399', textShadow: '0 3px 10px rgba(0,0,0,0.85)', animation: 'karaoke-sweep', durationMs: 1550, isWordByWord: true },
    { name: 'Active Box Rose', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#F43F5E', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '5px 12px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1400, isWordByWord: true },
    { name: 'Karaoke White Fill', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.38)', highlightColor: '#FFFFFF', strokeColor: '#000000', strokeWidth: 1.5, animation: 'karaoke-sweep', durationMs: 1500, isWordByWord: true },
    { name: 'Karaoke Coral Fill', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.42)', highlightColor: '#FF6B4A', textShadow: '0 3px 10px rgba(0,0,0,0.9)', animation: 'karaoke-sweep', durationMs: 1450, isWordByWord: true },
    { name: 'Active Box Amber', fontFamily: F_ANTON, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#F59E0B', backgroundColor: 'rgba(9,9,11,0.75)', backgroundPadding: '4px 12px', backgroundRadius: '6px', animation: 'highlight-box', durationMs: 1350, isWordByWord: true },
    { name: 'Sing-Along Serif', fontFamily: F_PLAYFAIR, fontSize: 28, fontWeight: 700, textColor: 'rgba(255,255,255,0.48)', highlightColor: '#FDE68A', textShadow: '0 3px 12px rgba(0,0,0,0.9)', animation: 'karaoke-sweep', durationMs: 1700, isWordByWord: true },
    { name: 'Active Mono Terminal', fontFamily: F_MONO, fontSize: 22, fontWeight: 600, textColor: '#E4E4E7', highlightColor: '#FF5733', backgroundColor: 'rgba(9,9,11,0.85)', backgroundPadding: '5px 12px', backgroundRadius: '4px', animation: 'highlight-box', durationMs: 1500, isWordByWord: true },
    { name: 'Devanagari Karaoke', fontFamily: F_DEVA, fontSize: 26, fontWeight: 700, textColor: 'rgba(255,255,255,0.5)', highlightColor: '#FACC15', textShadow: '0 3px 10px rgba(0,0,0,0.9)', animation: 'karaoke-sweep', durationMs: 1650, isWordByWord: true, previewWords: ['हर', 'शब्द', 'चमकेगा'] },
    { name: 'Active Box Ivory', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#EA580C', backgroundColor: 'rgba(9,9,11,0.82)', backgroundPadding: '5px 12px', backgroundRadius: '8px', animation: 'pop-bounce', durationMs: 1200, isWordByWord: true },
  ]),

  // === 112 NEW EXPANSION PACK STYLES (Total: 220 live animated caption styles) ===

  // 1B. Viral Bold Expansion (+11)
  ...buildCategory('Viral Bold', 'viral2', [
    { name: 'Beast Mode Gold', fontFamily: F_ANTON, fontSize: 34, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FBBF24', strokeColor: '#000000', strokeWidth: 2.5, textShadow: '0 6px 0 #000000', animation: 'slam-in', durationMs: 920, isWordByWord: true, previewWords: ['WAIT', 'FOR', 'IT'] },
    { name: 'Shockwave Cyan', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#22D3EE', strokeColor: '#083344', strokeWidth: 2, textShadow: '0 5px 16px rgba(34,211,238,0.45)', animation: 'pop-bounce', durationMs: 1000, isWordByWord: true, previewWords: ['INSANE', 'PLOT', 'TWIST'] },
    { name: 'Flame Sticker Red', fontFamily: F_BEBAS, fontSize: 37, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FDE047', backgroundColor: '#DC2626', backgroundPadding: '4px 14px', backgroundRadius: '6px', boxBorder: '2px solid #FFFFFF', animation: 'shake-impact', durationMs: 1050, previewWords: ['DON’T', 'MISS', 'THIS'] },
    { name: 'Turbo Green Pill', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 800, uppercase: true, textColor: '#052E16', highlightColor: '#000000', backgroundColor: '#22C55E', backgroundPadding: '5px 16px', backgroundRadius: '999px', animation: 'zoom-pulse', durationMs: 1050, previewWords: ['100%', 'REAL', 'PROOF'] },
    { name: 'Crimson Underbar', fontFamily: F_OSWALD, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#F43F5E', underlineColor: '#F43F5E', strokeColor: '#000000', strokeWidth: 1.5, animation: 'slide-up', durationMs: 980, isWordByWord: true },
    { name: 'Hinglish Punch Yellow', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', strokeColor: '#000000', strokeWidth: 2, textShadow: '0 5px 0 #000000', animation: 'pop-bounce', durationMs: 1020, isWordByWord: true, previewWords: ['BHAI', 'DEKH', 'YE'] },
    { name: 'Solar Flare Strike', fontFamily: F_SYNE, fontSize: 27, fontWeight: 800, uppercase: true, textColor: '#FEF9C3', highlightColor: '#F97316', strokeColor: '#09090B', strokeWidth: 1.8, textShadow: '3px 3px 0 #000000', animation: 'elastic-drop', durationMs: 1120 },
    { name: 'Midnight Box Lime', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#A3E635', highlightColor: '#FFFFFF', backgroundColor: 'rgba(9,9,11,0.9)', backgroundPadding: '5px 16px', backgroundRadius: '6px', boxBorder: '2px solid #A3E635', animation: 'rotate-snap', durationMs: 1080 },
    { name: 'Double Stroke Coral', fontFamily: F_ANTON, fontSize: 33, fontWeight: 700, uppercase: true, textColor: '#FFEDD5', highlightColor: '#FF5733', strokeColor: '#000000', strokeWidth: 2.2, textShadow: '0 6px 14px rgba(0,0,0,0.9)', animation: 'heartbeat', durationMs: 1100, isWordByWord: true },
    { name: 'Violet Pop Tape', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FDE047', backgroundColor: '#7C3AED', backgroundPadding: '5px 14px', backgroundRadius: '4px', tiltDeg: -1.5, animation: 'slam-in', durationMs: 1020 },
    { name: 'Hindi Fire Hook', fontFamily: F_DEVA, fontSize: 29, fontWeight: 800, textColor: '#FFFFFF', highlightColor: '#FF5733', strokeColor: '#000000', strokeWidth: 1.5, textShadow: '0 4px 0 #000000', animation: 'slam-in', durationMs: 1050, isWordByWord: true, previewWords: ['असली', 'राज', 'खुला'] },
  ]),

  // 2B. Kinetic Motion Expansion (+11)
  ...buildCategory('Kinetic Motion', 'kinetic2', [
    { name: 'Rocket Launch Up', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FB923C', textShadow: '0 4px 12px rgba(0,0,0,0.85)', animation: 'slide-up', durationMs: 880, isWordByWord: true },
    { name: 'Side Swipe Coral', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF6B4A', backgroundColor: 'rgba(9,9,11,0.75)', backgroundPadding: '4px 14px', backgroundRadius: '6px', animation: 'slide-right', durationMs: 900 },
    { name: 'Bounce Drop Mint', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, textColor: '#ECFDF5', highlightColor: '#34D399', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'elastic-drop', durationMs: 1150, previewWords: ['Catch', 'Every', 'Drop'] },
    { name: 'Rapid Type Amber', fontFamily: F_MONO, fontSize: 23, fontWeight: 700, textColor: '#FEF3C7', highlightColor: '#F59E0B', backgroundColor: 'rgba(9,9,11,0.82)', backgroundPadding: '5px 12px', backgroundRadius: '6px', animation: 'typewriter', durationMs: 1500 },
    { name: 'Hyper Zoom Sky', fontFamily: F_SYNE, fontSize: 26, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#38BDF8', textShadow: '0 4px 14px rgba(0,0,0,0.85)', animation: 'zoom-pulse', durationMs: 980 },
    { name: 'Lens Rack Focus', fontFamily: F_DM, fontSize: 28, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FACC15', textShadow: '0 3px 12px rgba(0,0,0,0.9)', animation: 'blur-focus', durationMs: 1180 },
    { name: 'Speed Italic Gold', fontFamily: F_OSWALD, fontSize: 32, fontWeight: 700, uppercase: true, italic: true, textColor: '#FEF08A', highlightColor: '#FFFFFF', strokeColor: '#000000', strokeWidth: 1.4, animation: 'skew-dash', durationMs: 960 },
    { name: 'Soft Tide Rise', fontFamily: F_BRICOLAGE, fontSize: 27, fontWeight: 600, textColor: '#E0F2FE', highlightColor: '#7DD3FC', textShadow: '0 3px 10px rgba(0,0,0,0.8)', animation: 'wave-float', durationMs: 1500 },
    { name: 'Tick Pendulum', fontFamily: F_MARKER, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FDE047', textShadow: '2px 2px 0 #09090B', animation: 'swing-pendulum', durationMs: 1350 },
    { name: 'Airy Track Expand', fontFamily: F_OSWALD, fontSize: 26, fontWeight: 600, uppercase: true, letterSpacing: '0.18em', textColor: '#FFFFFF', highlightColor: '#FF5733', textShadow: '0 2px 12px rgba(0,0,0,0.85)', animation: 'track-breathe', durationMs: 1800 },
    { name: 'Hinglish Speed Cut', fontFamily: F_BEBAS, fontSize: 35, fontWeight: 700, uppercase: true, italic: true, textColor: '#FFFFFF', highlightColor: '#22C55E', strokeColor: '#000000', strokeWidth: 1.2, animation: 'slide-left', durationMs: 920, previewWords: ['RUKO', 'ZARA', 'SABAR'] },
  ]),

  // 3B. Neon & Glow Expansion (+11)
  ...buildCategory('Neon & Glow', 'neon2', [
    { name: 'Cyber Violet Tube', fontFamily: F_SYNE, fontSize: 27, fontWeight: 800, uppercase: true, textColor: '#F5F3FF', highlightColor: '#C084FC', textShadow: '0 0 12px #A855F7, 0 0 26px rgba(168,85,247,0.75)', animation: 'glow-pulse', durationMs: 1350 },
    { name: 'Acid Lime Laser', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#F7FEE7', highlightColor: '#A3E635', textShadow: '0 0 10px #84CC16, 0 0 24px rgba(132,204,22,0.75)', animation: 'slam-in', durationMs: 1080 },
    { name: 'Electric Magenta', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FDF2F8', highlightColor: '#F472B6', textShadow: '0 0 12px #EC4899, 0 0 28px rgba(236,72,153,0.7)', animation: 'pop-bounce', durationMs: 1120, isWordByWord: true },
    { name: 'Vaporwave Sunset', fontFamily: F_BEBAS, fontSize: 37, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FDE047', gradientText: 'linear-gradient(90deg, #F472B6, #FB923C, #FDE047)', textShadow: '0 0 18px rgba(244,114,182,0.55)', animation: 'shimmer-sweep', durationMs: 1600 },
    { name: 'Cobalt Arc Frame', fontFamily: F_MONO, fontSize: 22, fontWeight: 700, uppercase: true, textColor: '#DBEAFE', highlightColor: '#60A5FA', backgroundColor: 'rgba(15,23,42,0.75)', backgroundPadding: '6px 14px', backgroundRadius: '8px', boxBorder: '1px solid #3B82F6', textShadow: '0 0 10px rgba(59,130,246,0.85)', animation: 'glow-pulse', durationMs: 1300 },
    { name: 'Solaris Gold Beam', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', gradientText: 'linear-gradient(90deg, #FEF08A, #F59E0B, #FEF9C3)', textShadow: '0 0 14px rgba(245,158,11,0.6)', animation: 'shimmer-sweep', durationMs: 1650 },
    { name: 'Glacier Aqua Neon', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 700, textColor: '#ECFEFF', highlightColor: '#22D3EE', textShadow: '0 0 14px #06B6D4, 0 0 28px rgba(6,182,212,0.65)', animation: 'wave-float', durationMs: 1550 },
    { name: 'Ultraviolet Pill', fontFamily: F_OSWALD, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#E879F9', backgroundColor: 'rgba(88,28,135,0.55)', backgroundPadding: '5px 16px', backgroundRadius: '999px', boxBorder: '1px solid rgba(232,121,249,0.75)', textShadow: '0 0 10px rgba(232,121,249,0.7)', animation: 'heartbeat', durationMs: 1280 },
    { name: 'Peach Glow Script', fontFamily: F_CAVEAT, fontSize: 38, fontWeight: 700, textColor: '#FFF7ED', highlightColor: '#FB923C', textShadow: '0 0 12px rgba(251,146,60,0.85), 0 3px 8px rgba(0,0,0,0.85)', animation: 'fade-rise', durationMs: 1450 },
    { name: 'Hyper Mint Edge', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#ECFDF5', highlightColor: '#10B981', strokeColor: '#022C22', strokeWidth: 1.5, textShadow: '0 0 14px rgba(16,185,129,0.85)', animation: 'zoom-pulse', durationMs: 1200 },
    { name: 'Hindi Neon Spark', fontFamily: F_DEVA, fontSize: 27, fontWeight: 700, textColor: '#FFF7ED', highlightColor: '#38BDF8', textShadow: '0 0 12px rgba(56,189,248,0.85), 0 3px 10px rgba(0,0,0,0.9)', animation: 'glow-pulse', durationMs: 1400, previewWords: ['चमकेगा', 'आपका', 'वीडियो'] },
  ]),

  // 4B. Editorial Expansion (+11)
  ...buildCategory('Editorial', 'editorial2', [
    { name: 'BBC Headline Bar', fontFamily: F_DM, fontSize: 22, fontWeight: 700, uppercase: true, letterSpacing: '0.05em', textColor: '#FFFFFF', highlightColor: '#FACC15', backgroundColor: '#991B1B', backgroundPadding: '6px 16px', backgroundRadius: '2px', animation: 'slide-left', durationMs: 1250 },
    { name: 'Cream Serif Card', fontFamily: F_PLAYFAIR, fontSize: 26, fontWeight: 600, textColor: '#1C1917', highlightColor: '#C2410C', backgroundColor: '#FEF3C7', backgroundPadding: '6px 16px', backgroundRadius: '4px', animation: 'fade-rise', durationMs: 1500 },
    { name: 'Clean Subtitle Pill', fontFamily: F_DM, fontSize: 23, fontWeight: 600, textColor: '#FFFFFF', highlightColor: '#FF5733', backgroundColor: 'rgba(0,0,0,0.68)', backgroundPadding: '6px 16px', backgroundRadius: '999px', animation: 'fade-rise', durationMs: 1450 },
    { name: 'Netflix Crisp White', fontFamily: F_DM, fontSize: 25, fontWeight: 600, textColor: '#FFFFFF', highlightColor: '#FDE047', textShadow: '0 2px 4px rgba(0,0,0,0.95), 0 0 10px rgba(0,0,0,0.75)', animation: 'fade-rise', durationMs: 1700, previewWords: ['True', 'Story', 'Begins'] },
    { name: 'Classic Yellow Cinema', fontFamily: F_DM, fontSize: 25, fontWeight: 600, textColor: '#FDE047', highlightColor: '#FFFFFF', textShadow: '0 2px 5px rgba(0,0,0,0.98)', animation: 'fade-rise', durationMs: 1750, previewWords: ['Scene', 'One', 'Action'] },
    { name: 'Architectural Mono', fontFamily: F_MONO, fontSize: 20, fontWeight: 500, uppercase: true, letterSpacing: '0.12em', textColor: '#F4F4F5', highlightColor: '#38BDF8', backgroundColor: 'rgba(24,24,27,0.86)', backgroundPadding: '6px 14px', backgroundRadius: '2px', boxBorder: '1px solid rgba(255,255,255,0.16)', animation: 'track-breathe', durationMs: 1950 },
    { name: 'Press Quote Italic', fontFamily: F_PLAYFAIR, fontSize: 28, fontWeight: 600, italic: true, textColor: '#FEF9C3', highlightColor: '#FFFFFF', underlineColor: 'rgba(254,249,195,0.4)', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'slide-up', durationMs: 1550 },
    { name: 'Indigo Glass Strip', fontFamily: F_BRICOLAGE, fontSize: 24, fontWeight: 600, textColor: '#EEF2FF', highlightColor: '#A5B4FC', backgroundColor: 'rgba(30,27,75,0.78)', backgroundPadding: '6px 16px', backgroundRadius: '8px', boxBorder: '1px solid rgba(165,180,252,0.3)', animation: 'blur-focus', durationMs: 1450 },
    { name: 'Journalist Slate', fontFamily: F_OSWALD, fontSize: 26, fontWeight: 600, uppercase: true, letterSpacing: '0.07em', textColor: '#FFFFFF', highlightColor: '#F97316', backgroundColor: 'rgba(24,24,27,0.88)', backgroundPadding: '5px 14px', backgroundRadius: '3px', animation: 'slide-right', durationMs: 1200 },
    { name: 'Paper Ink Outline', fontFamily: F_PLAYFAIR, fontSize: 27, fontWeight: 700, textColor: '#09090B', highlightColor: '#FF5733', backgroundColor: '#FFFFFF', backgroundPadding: '5px 16px', backgroundRadius: '2px', boxBorder: '1px solid #09090B', animation: 'slide-up', durationMs: 1350 },
    { name: 'Urdu/Hindi Soft Sub', fontFamily: F_DEVA, fontSize: 24, fontWeight: 600, textColor: '#FAFAF9', highlightColor: '#FBBF24', backgroundColor: 'rgba(9,9,11,0.64)', backgroundPadding: '6px 14px', backgroundRadius: '8px', animation: 'fade-rise', durationMs: 1650, previewWords: ['सही', 'बात', 'यही'] },
  ]),

  // 5B. Comic & Retro Expansion (+10)
  ...buildCategory('Comic & Retro', 'retro2', [
    { name: 'Pop Art Cyan', fontFamily: F_MARKER, fontSize: 27, fontWeight: 700, uppercase: true, textColor: '#22D3EE', highlightColor: '#FACC15', strokeColor: '#000000', strokeWidth: 2, textShadow: '3px 3px 0 #000000', tiltDeg: 2, animation: 'pop-bounce', durationMs: 1050 },
    { name: 'Retro Dossier', fontFamily: F_MONO, fontSize: 21, fontWeight: 700, uppercase: true, textColor: '#FEF3C7', highlightColor: '#F97316', backgroundColor: '#451A03', backgroundPadding: '6px 12px', backgroundRadius: '2px', boxBorder: '2px solid #F59E0B', animation: 'typewriter', durationMs: 1550 },
    { name: 'Sketchbook Red', fontFamily: F_CAVEAT, fontSize: 38, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FB7185', textShadow: '2px 2px 0 #881337', tiltDeg: -2, animation: 'swing-pendulum', durationMs: 1450 },
    { name: 'Synthwave Chrome', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, italic: true, textColor: '#FFFFFF', highlightColor: '#F472B6', gradientText: 'linear-gradient(180deg, #E0F2FE 0%, #FFFFFF 45%, #F472B6 55%, #7C3AED 100%)', textShadow: '0 3px 0 #2E1065', animation: 'skew-dash', durationMs: 1200 },
    { name: 'Pulp Comic Box', fontFamily: F_ANTON, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#09090B', highlightColor: '#FFFFFF', backgroundColor: '#FACC15', backgroundPadding: '4px 12px', backgroundRadius: '2px', boxBorder: '3px solid #09090B', textShadow: '2px 2px 0 #FFFFFF', tiltDeg: -2, animation: 'slam-in', durationMs: 1050 },
    { name: '90s TV Subtitle', fontFamily: F_MONO, fontSize: 22, fontWeight: 700, textColor: '#FDE047', highlightColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.9)', backgroundPadding: '4px 10px', backgroundRadius: '0px', animation: 'typewriter', durationMs: 1500 },
    { name: 'Comic Zap Pink', fontFamily: F_MARKER, fontSize: 26, fontWeight: 700, uppercase: true, textColor: '#FDF2F8', highlightColor: '#FDE047', backgroundColor: '#DB2777', backgroundPadding: '4px 12px', backgroundRadius: '8px', boxBorder: '2px solid #000000', tiltDeg: 1.5, animation: 'shake-impact', durationMs: 1120 },
    { name: 'Sepia Film Reel', fontFamily: F_PLAYFAIR, fontSize: 27, fontWeight: 700, italic: true, textColor: '#FEF3C7', highlightColor: '#D97706', textShadow: '2px 2px 0 #451A03', animation: 'fade-rise', durationMs: 1650 },
    { name: 'CRT Amber Terminal', fontFamily: F_MONO, fontSize: 22, fontWeight: 600, uppercase: true, textColor: '#FBBF24', highlightColor: '#FFFFFF', backgroundColor: '#1C1917', backgroundPadding: '5px 12px', backgroundRadius: '4px', boxBorder: '1px solid #B45309', textShadow: '0 0 8px rgba(251,191,36,0.65)', animation: 'glitch-rgb', durationMs: 1300 },
    { name: 'Pixel Berry Pop', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#F472B6', highlightColor: '#4ADE80', strokeColor: '#000000', strokeWidth: 2, textShadow: '4px 4px 0 #000000', animation: 'heartbeat', durationMs: 1100 },
  ]),

  // 6B. Luxe & Fashion Expansion (+10)
  ...buildCategory('Luxe & Fashion', 'luxe2', [
    { name: 'Diamond White Track', fontFamily: F_SYNE, fontSize: 22, fontWeight: 700, uppercase: true, letterSpacing: '0.24em', textColor: '#FFFFFF', highlightColor: '#E0F2FE', textShadow: '0 0 12px rgba(255,255,255,0.45)', animation: 'track-breathe', durationMs: 2250 },
    { name: '24K Gold Serif', fontFamily: F_PLAYFAIR, fontSize: 31, fontWeight: 700, textColor: '#FDE68A', highlightColor: '#FFFFFF', gradientText: 'linear-gradient(90deg, #B45309, #FEF08A, #FFFFFF, #F59E0B)', textShadow: '0 4px 14px rgba(0,0,0,0.85)', animation: 'shimmer-sweep', durationMs: 2050 },
    { name: 'Parisian Cream', fontFamily: F_PLAYFAIR, fontSize: 29, fontWeight: 600, italic: true, textColor: '#FEF3C7', highlightColor: '#FB7185', backgroundColor: 'rgba(28,25,23,0.7)', backgroundPadding: '6px 18px', backgroundRadius: '2px', boxBorder: '1px solid rgba(254,243,199,0.35)', animation: 'fade-rise', durationMs: 1750 },
    { name: 'Platinum Edge', fontFamily: F_OSWALD, fontSize: 27, fontWeight: 500, uppercase: true, letterSpacing: '0.16em', textColor: '#F4F4F5', highlightColor: '#38BDF8', underlineColor: '#E4E4E7', animation: 'blur-focus', durationMs: 1650 },
    { name: 'Emerald Velvet', fontFamily: F_PLAYFAIR, fontSize: 29, fontWeight: 700, textColor: '#ECFDF5', highlightColor: '#FDE68A', backgroundColor: 'rgba(6,78,59,0.78)', backgroundPadding: '6px 18px', backgroundRadius: '4px', boxBorder: '1px solid rgba(253,230,138,0.45)', animation: 'slide-up', durationMs: 1600 },
    { name: 'Rose Gold Glow', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 600, letterSpacing: '0.08em', uppercase: true, textColor: '#FFE4E6', highlightColor: '#FFFFFF', gradientText: 'linear-gradient(90deg, #FECDD3, #FB7185, #FDE68A)', animation: 'shimmer-sweep', durationMs: 1950 },
    { name: 'Couture Mono', fontFamily: F_MONO, fontSize: 20, fontWeight: 500, uppercase: true, letterSpacing: '0.2em', textColor: '#FFFFFF', highlightColor: '#FDE68A', textShadow: '0 2px 10px rgba(0,0,0,0.9)', animation: 'track-breathe', durationMs: 2100 },
    { name: 'Marble Ivory Box', fontFamily: F_DM, fontSize: 22, fontWeight: 600, uppercase: true, letterSpacing: '0.14em', textColor: '#18181B', highlightColor: '#D97706', backgroundColor: 'rgba(255,255,255,0.94)', backgroundPadding: '7px 18px', backgroundRadius: '1px', animation: 'slide-up', durationMs: 1550 },
    { name: 'Midnight Gold Line', fontFamily: F_BEBAS, fontSize: 33, fontWeight: 700, uppercase: true, letterSpacing: '0.12em', textColor: '#FEF9C3', highlightColor: '#F59E0B', underlineColor: '#F59E0B', textShadow: '0 3px 12px rgba(0,0,0,0.85)', animation: 'glow-pulse', durationMs: 1800 },
    { name: 'Signature Script', fontFamily: F_CAVEAT, fontSize: 39, fontWeight: 700, textColor: '#FDE68A', highlightColor: '#FFFFFF', textShadow: '0 3px 14px rgba(0,0,0,0.85)', animation: 'fade-rise', durationMs: 1850 },
  ]),

  // 7B. 3D & Glitch Expansion (+10)
  ...buildCategory('3D & Glitch', 'fx3d2', [
    { name: 'Matrix Cyan Split', fontFamily: F_MONO, fontSize: 23, fontWeight: 700, uppercase: true, textColor: '#ECFEFF', highlightColor: '#22D3EE', textShadow: '3px 0 0 #06B6D4, -3px 0 0 #EC4899', animation: 'glitch-rgb', durationMs: 1000 },
    { name: '3D Fire Extrude', fontFamily: F_ANTON, fontSize: 33, fontWeight: 700, uppercase: true, textColor: '#FEF08A', highlightColor: '#FFFFFF', textShadow: '1px 1px 0 #EA580C, 2px 2px 0 #C2410C, 3px 3px 0 #9A3412, 4px 4px 0 #431407, 6px 6px 12px rgba(0,0,0,0.9)', animation: 'slam-in', durationMs: 1100 },
    { name: '3D Royal Blue', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#38BDF8', textShadow: '1px 1px 0 #2563EB, 2px 2px 0 #1D4ED8, 3px 3px 0 #1E40AF, 5px 5px 12px rgba(0,0,0,0.85)', animation: 'pop-bounce', durationMs: 1120 },
    { name: 'Flip Prism Mint', fontFamily: F_BEBAS, fontSize: 35, fontWeight: 700, uppercase: true, textColor: '#ECFDF5', highlightColor: '#34D399', backgroundColor: 'rgba(6,78,59,0.75)', backgroundPadding: '5px 14px', backgroundRadius: '6px', boxBorder: '1px solid #34D399', animation: 'flip-y', durationMs: 1380 },
    { name: 'Shutter Flip Rose', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFE4E6', highlightColor: '#FB7185', backgroundColor: 'rgba(9,9,11,0.82)', backgroundPadding: '5px 14px', backgroundRadius: '4px', animation: 'flip-x', durationMs: 1300 },
    { name: 'Bass Shake Lime', fontFamily: F_ANTON, fontSize: 33, fontWeight: 700, uppercase: true, textColor: '#A3E635', highlightColor: '#FFFFFF', strokeColor: '#000000', strokeWidth: 2, textShadow: '3px 3px 0 #000000', animation: 'shake-impact', durationMs: 950 },
    { name: 'Holo Double Vision', fontFamily: F_SYNE, fontSize: 27, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FDE047', textShadow: '3px 2px 0 #7C3AED, -3px -2px 0 #06B6D4', animation: 'glitch-rgb', durationMs: 1100 },
    { name: 'Steel Block 3D', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#F4F4F5', highlightColor: '#FF5733', textShadow: '1px 1px 0 #71717A, 2px 2px 0 #52525B, 3px 3px 0 #27272A, 5px 5px 10px #000000', animation: 'rotate-snap', durationMs: 1150 },
    { name: 'Warp Skew Neon', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FDE047', highlightColor: '#22D3EE', textShadow: '2px 2px 0 #EC4899, 4px 4px 0 #000000', animation: 'skew-dash', durationMs: 1080 },
    { name: 'Crash Drop Gold', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FBBF24', textShadow: '2px 2px 0 #92400E, 4px 4px 0 #000000', animation: 'elastic-drop', durationMs: 1150 },
  ]),

  // 8B. Karaoke Fill Expansion (+10)
  ...buildCategory('Karaoke Fill', 'karaoke2', [
    { name: 'Karaoke Red Hot', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.42)', highlightColor: '#EF4444', strokeColor: '#000000', strokeWidth: 1.5, animation: 'karaoke-sweep', durationMs: 1450, isWordByWord: true },
    { name: 'Karaoke Lime Glow', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.45)', highlightColor: '#A3E635', textShadow: '0 0 12px rgba(163,230,53,0.45)', animation: 'karaoke-sweep', durationMs: 1450, isWordByWord: true },
    { name: 'Karaoke Cyan Pop', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.45)', highlightColor: '#22D3EE', strokeColor: '#083344', strokeWidth: 1.2, animation: 'karaoke-sweep', durationMs: 1400, isWordByWord: true },
    { name: 'Active Box Violet', fontFamily: F_BRICOLAGE, fontSize: 27, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#8B5CF6', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '5px 12px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1380, isWordByWord: true },
    { name: 'Active Box Emerald', fontFamily: F_ANTON, fontSize: 29, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#10B981', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '4px 12px', backgroundRadius: '6px', animation: 'highlight-box', durationMs: 1350, isWordByWord: true },
    { name: 'Active Box Gold', fontFamily: F_BEBAS, fontSize: 34, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#F59E0B', backgroundColor: 'rgba(9,9,11,0.8)', backgroundPadding: '4px 12px', backgroundRadius: '6px', animation: 'highlight-box', durationMs: 1400, isWordByWord: true },
    { name: 'Active Box Pink', fontFamily: F_SYNE, fontSize: 25, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#EC4899', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '5px 12px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1380, isWordByWord: true },
    { name: 'Karaoke Marker Yellow', fontFamily: F_MARKER, fontSize: 27, fontWeight: 700, uppercase: true, textColor: 'rgba(255,255,255,0.48)', highlightColor: '#FACC15', textShadow: '2px 2px 0 #000000', animation: 'karaoke-sweep', durationMs: 1500, isWordByWord: true },
    { name: 'Karaoke Hinglish Beat', fontFamily: F_BRICOLAGE, fontSize: 28, fontWeight: 800, uppercase: true, textColor: 'rgba(255,255,255,0.45)', highlightColor: '#FF5733', strokeColor: '#000000', strokeWidth: 1.5, animation: 'karaoke-sweep', durationMs: 1450, isWordByWord: true, previewWords: ['AB', 'MAZA', 'AAYEGA'] },
    { name: 'Active Devanagari Box', fontFamily: F_DEVA, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FF5733', backgroundColor: 'rgba(9,9,11,0.82)', backgroundPadding: '5px 14px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1450, isWordByWord: true, previewWords: ['सुनो', 'ध्यान', 'से'] },
  ]),

  // 9. Gaming & Stream (14 NEW)
  ...buildCategory('Gaming & Stream', 'gaming', [
    { name: 'Valorant Clutch Red', fontFamily: F_BEBAS, fontSize: 36, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF4655', backgroundColor: 'rgba(15,25,35,0.88)', backgroundPadding: '4px 16px', backgroundRadius: '2px', boxBorder: '2px solid #FF4655', animation: 'slam-in', durationMs: 920, isWordByWord: true, previewWords: ['CLUTCH', '1V4', 'ACE'] },
    { name: 'BGMI Chicken Dinner', fontFamily: F_ANTON, fontSize: 32, fontWeight: 700, uppercase: true, textColor: '#FEF08A', highlightColor: '#FFFFFF', backgroundColor: 'rgba(24,24,27,0.85)', backgroundPadding: '5px 14px', backgroundRadius: '4px', boxBorder: '2px solid #F59E0B', textShadow: '0 4px 10px rgba(0,0,0,0.9)', animation: 'pop-bounce', durationMs: 980, isWordByWord: true, previewWords: ['OP', 'HEADSHOT', 'BRO'] },
    { name: 'Esports HUD Cyan', fontFamily: F_MONO, fontSize: 22, fontWeight: 700, uppercase: true, textColor: '#ECFEFF', highlightColor: '#22D3EE', backgroundColor: 'rgba(8,47,73,0.82)', backgroundPadding: '5px 14px', backgroundRadius: '4px', boxBorder: '1px solid #22D3EE', textShadow: '0 0 8px rgba(34,211,238,0.65)', animation: 'slide-left', durationMs: 1050, previewWords: ['LIVE', 'KILL', 'STREAK'] },
    { name: 'Twitch Purple Alert', fontFamily: F_BRICOLAGE, fontSize: 27, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#E9D5FF', backgroundColor: '#9146FF', backgroundPadding: '5px 14px', backgroundRadius: '6px', boxBorder: '2px solid #FFFFFF', animation: 'zoom-pulse', durationMs: 1000, previewWords: ['CHAT', 'GOING', 'CRAZY'] },
    { name: 'Kick Acid Green', fontFamily: F_ANTON, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#09090B', highlightColor: '#000000', backgroundColor: '#53FC18', backgroundPadding: '4px 14px', backgroundRadius: '4px', boxBorder: '2px solid #09090B', animation: 'slam-in', durationMs: 950, previewWords: ['W', 'STREAM', 'MOMENT'] },
    { name: 'GTA Wanted Amber', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFBEB', highlightColor: '#F59E0B', strokeColor: '#000000', strokeWidth: 2, textShadow: '3px 3px 0 #000000', animation: 'shake-impact', durationMs: 1020, previewWords: ['MISSION', 'PASSED', 'NOW'] },
    { name: 'RGB Gamer Glitch', fontFamily: F_SYNE, fontSize: 26, fontWeight: 800, uppercase: true, textColor: '#FFFFFF', highlightColor: '#53FC18', textShadow: '2px 0 0 #EF4444, -2px 0 0 #22D3EE', animation: 'glitch-rgb', durationMs: 980, isWordByWord: true },
    { name: 'FPS Crosshair Lime', fontFamily: F_MONO, fontSize: 23, fontWeight: 700, uppercase: true, textColor: '#4ADE80', highlightColor: '#FACC15', backgroundColor: 'rgba(9,9,11,0.86)', backgroundPadding: '5px 12px', backgroundRadius: '3px', boxBorder: '1px solid rgba(74,222,128,0.65)', animation: 'typewriter', durationMs: 1250 },
    { name: 'Stream Reaction Pop', fontFamily: F_MARKER, fontSize: 27, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', strokeColor: '#000000', strokeWidth: 2, tiltDeg: -2, animation: 'rotate-snap', durationMs: 980, previewWords: ['NO', 'WAY', 'GG'] },
    { name: 'Boss Fight Crimson', fontFamily: F_ANTON, fontSize: 33, fontWeight: 700, uppercase: true, textColor: '#FEE2E2', highlightColor: '#EF4444', strokeColor: '#450A0A', strokeWidth: 2, textShadow: '0 0 14px rgba(239,68,68,0.8)', animation: 'heartbeat', durationMs: 1020 },
    { name: 'Speedrun Gold Split', fontFamily: F_BEBAS, fontSize: 35, fontWeight: 700, uppercase: true, italic: true, textColor: '#FDE047', highlightColor: '#4ADE80', backgroundColor: 'rgba(9,9,11,0.82)', backgroundPadding: '4px 14px', backgroundRadius: '4px', animation: 'skew-dash', durationMs: 900 },
    { name: 'Raid Alert Magenta', fontFamily: F_OSWALD, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#F472B6', backgroundColor: 'rgba(131,24,67,0.78)', backgroundPadding: '5px 14px', backgroundRadius: '6px', boxBorder: '1px solid #F472B6', animation: 'glow-pulse', durationMs: 1180 },
    { name: 'Arcade Coin Flip', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FACC15', highlightColor: '#FFFFFF', strokeColor: '#000000', strokeWidth: 2, animation: 'flip-y', durationMs: 1200 },
    { name: 'Hindi Gaming Hype', fontFamily: F_DEVA, fontSize: 28, fontWeight: 800, textColor: '#FFFFFF', highlightColor: '#53FC18', strokeColor: '#000000', strokeWidth: 1.5, textShadow: '0 4px 0 #000000', animation: 'pop-bounce', durationMs: 980, isWordByWord: true, previewWords: ['भाई', 'ओपी', 'शॉट'] },
  ]),

  // 10. Podcast & Reels (14 NEW)
  ...buildCategory('Podcast & Reels', 'podcast', [
    { name: 'Podcast Clean Amber', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#F59E0B', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '6px 14px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1350, isWordByWord: true, previewWords: ['The', 'Real', 'Secret'] },
    { name: 'Joe Studio Bold', fontFamily: F_OSWALD, fontSize: 31, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FACC15', strokeColor: '#000000', strokeWidth: 1.5, textShadow: '0 3px 12px rgba(0,0,0,0.9)', animation: 'pop-bounce', durationMs: 1080, isWordByWord: true },
    { name: 'Founder Talk Crisp', fontFamily: F_DM, fontSize: 25, fontWeight: 700, textColor: '#FAFAF9', highlightColor: '#FF5733', backgroundColor: 'rgba(24,24,27,0.84)', backgroundPadding: '6px 14px', backgroundRadius: '6px', animation: 'slide-up', durationMs: 1200 },
    { name: 'Dual Host Cyan', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#38BDF8', backgroundColor: 'rgba(9,9,11,0.76)', backgroundPadding: '6px 14px', backgroundRadius: '8px', boxBorder: '1px solid rgba(56,189,248,0.35)', animation: 'highlight-box', durationMs: 1350, isWordByWord: true },
    { name: 'Dual Guest Coral', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FB7185', backgroundColor: 'rgba(9,9,11,0.76)', backgroundPadding: '6px 14px', backgroundRadius: '8px', boxBorder: '1px solid rgba(251,113,133,0.35)', animation: 'highlight-box', durationMs: 1350, isWordByWord: true },
    { name: 'Mic Drop White', fontFamily: F_ANTON, fontSize: 30, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#4ADE80', textShadow: '0 4px 14px rgba(0,0,0,0.9)', animation: 'karaoke-sweep', durationMs: 1450, isWordByWord: true },
    { name: 'Reel Story Soft', fontFamily: F_DM, fontSize: 25, fontWeight: 600, textColor: '#FFFFFF', highlightColor: '#FDE68A', textShadow: '0 2px 10px rgba(0,0,0,0.9)', animation: 'fade-rise', durationMs: 1450, previewWords: ['Listen', 'To', 'This'] },
    { name: 'Money Mindset Green', fontFamily: F_BEBAS, fontSize: 35, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#22C55E', strokeColor: '#000000', strokeWidth: 1.5, textShadow: '0 4px 0 #000000', animation: 'slam-in', durationMs: 1020, isWordByWord: true },
    { name: 'Deep Talk Serif', fontFamily: F_PLAYFAIR, fontSize: 27, fontWeight: 600, italic: true, textColor: '#F4F4F5', highlightColor: '#F59E0B', textShadow: '0 3px 12px rgba(0,0,0,0.92)', animation: 'blur-focus', durationMs: 1550 },
    { name: 'Shorts Punch Tag', fontFamily: F_BRICOLAGE, fontSize: 26, fontWeight: 800, uppercase: true, textColor: '#09090B', highlightColor: '#FF5733', backgroundColor: '#FDE047', backgroundPadding: '5px 14px', backgroundRadius: '6px', animation: 'zoom-pulse', durationMs: 1050 },
    { name: 'Late Night Radio', fontFamily: F_MONO, fontSize: 21, fontWeight: 600, textColor: '#FED7AA', highlightColor: '#FB923C', backgroundColor: 'rgba(28,25,23,0.82)', backgroundPadding: '6px 14px', backgroundRadius: '6px', animation: 'typewriter', durationMs: 1600 },
    { name: 'Viral Advice Pill', fontFamily: F_DM, fontSize: 24, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#A3E635', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '6px 16px', backgroundRadius: '999px', boxBorder: '1px solid rgba(163,230,53,0.35)', animation: 'slide-up', durationMs: 1220 },
    { name: 'Desi Podcast Hindi', fontFamily: F_DEVA, fontSize: 26, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FACC15', backgroundColor: 'rgba(9,9,11,0.78)', backgroundPadding: '6px 14px', backgroundRadius: '8px', animation: 'highlight-box', durationMs: 1400, isWordByWord: true, previewWords: ['आज', 'की', 'सच्चाई'] },
    { name: 'Hinglish Mentor Bar', fontFamily: F_BRICOLAGE, fontSize: 27, fontWeight: 700, uppercase: true, textColor: '#FFFFFF', highlightColor: '#FF5733', strokeColor: '#000000', strokeWidth: 1.5, textShadow: '0 4px 12px rgba(0,0,0,0.9)', animation: 'pop-bounce', durationMs: 1080, isWordByWord: true, previewWords: ['GAME', 'CHANGE', 'HOGA'] },
  ]),
];
