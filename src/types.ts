export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface ClipCandidate {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  peakScore: number;
  hookLine: string;
  reason: string;
  focalX: number; // 15..85 horizontal focal center for 16:9 -> 9:16 crop
  transcript: TranscriptSegment[];
}

export interface DubTrack {
  targetLanguageCode: string;
  targetLanguageName: string;
  voice: string;
  secondaryVoice?: string;
  multiSpeaker?: boolean;
  translatedFullText: string;
  translatedSegments: TranscriptSegment[];
  audioUrl: string; // blob/object URL in session
  audioBase64?: string;
  mimeType: string;
  rtl?: boolean;
  createdAt: number;
}

export type LivePlatform = 'youtube' | 'twitch' | 'kick' | 'hls' | 'direct' | 'other';

export interface LiveStreamInfo {
  platform: LivePlatform;
  channelName?: string;
  embedId?: string;
  hlsUrl?: string;
  isLive: boolean;
}

export type LayoutMode = 'crop' | 'blur' | 'split';
export type SafeZoneMode = 'off' | 'reels' | 'shorts' | 'tiktok';
export type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type ExportFormat = 'mp4' | 'webm';

export interface BrandKit {
  handle: string;
  logoDataUrl?: string;
  opacity: number; // 0.2..1
  position: WatermarkPosition;
  accentColor: string;
  enabled: boolean;
}

export interface SilenceRegion {
  start: number;
  end: number;
}

export interface FaceKeyframe {
  time: number;
  focalX: number; // 15..85
  leftX?: number; // 12..46 when dual speakers detected
  rightX?: number; // 54..88 when dual speakers detected
  speakerCount?: number; // 1 or 2+
}

export interface SocialKit {
  titles: string[];
  description: string;
  hashtags: string[];
  hookIdeas: string[];
  bestTimeToPost: string;
}

export interface VideoProject {
  id: string;
  sourceType: 'link' | 'upload' | 'sample' | 'live';
  sourceUrl?: string;
  youtubeId?: string | null;
  isDirectVideo?: boolean;
  isHlsStream?: boolean;
  liveInfo?: LiveStreamInfo;
  localVideoUrl?: string;
  fileName?: string;
  thumbnailUrl?: string;
  title: string;
  channel: string;
  durationSeconds: number;
  analyzedSeconds?: number;
  audioTruncated?: boolean;
  transcriptChunks?: number;
  silenceRegions?: SilenceRegion[];
  summary: string;
  sourceLanguage: string;
  sourceLanguageCode: string;
  engagementCurve: number[];
  clips: ClipCandidate[];
  rawTranscript?: string;
  sources?: Array<{ url: string; title?: string }>;
  createdAt: number;
}

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  region: 'India' | 'Global' | 'Europe' | 'Asia' | 'Middle East' | 'Africa' | 'Americas';
  rtl?: boolean;
  sampleLine: string;
}

export type CaptionCategory =
  | 'All'
  | 'Viral Bold'
  | 'Kinetic Motion'
  | 'Neon & Glow'
  | 'Editorial'
  | 'Comic & Retro'
  | 'Luxe & Fashion'
  | '3D & Glitch'
  | 'Karaoke Fill'
  | 'Gaming & Stream'
  | 'Podcast & Reels';

export type CaptionAnimationId =
  | 'pop-bounce'
  | 'slam-in'
  | 'slide-up'
  | 'slide-left'
  | 'slide-right'
  | 'zoom-pulse'
  | 'elastic-drop'
  | 'flip-y'
  | 'flip-x'
  | 'rotate-snap'
  | 'wave-float'
  | 'glow-pulse'
  | 'typewriter'
  | 'glitch-rgb'
  | 'shake-impact'
  | 'blur-focus'
  | 'skew-dash'
  | 'fade-rise'
  | 'karaoke-sweep'
  | 'highlight-box'
  | 'shimmer-sweep'
  | 'swing-pendulum'
  | 'heartbeat'
  | 'track-breathe';

export interface CaptionStyle {
  id: string;
  name: string;
  category: Exclude<CaptionCategory, 'All'>;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic?: boolean;
  uppercase?: boolean;
  letterSpacing: string;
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
  previewWords: [string, string, string];
}

export interface SubtitleRegion {
  id: string;
  x: number; // 0..100 percent
  y: number; // 0..100 percent
  width: number; // 2..100 percent
  height: number; // 2..100 percent
  label?: string;
}

export interface SubtitleStreamInfo {
  index: number;
  codec: string;
  language?: string;
  title?: string;
}

export type ActiveTab = 'clip' | 'autoclip' | 'live' | 'dub' | 'captions' | 'clean';
