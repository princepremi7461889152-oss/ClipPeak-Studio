import {
  BrandKit,
  CaptionStyle,
  ExportFormat,
  FaceKeyframe,
  SilenceRegion,
  TranscriptSegment,
} from '../types';
import { matchKeywordEmoji } from './emojiPopups';
import { parseApiJson } from './api';

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds || 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function segmentsToSrt(segments: TranscriptSegment[]): string {
  return segments
    .map(
      (seg, idx) =>
        `${idx + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text}`
    )
    .join('\n\n');
}

export function segmentsToVtt(segments: TranscriptSegment[]): string {
  const body = segments
    .map(
      (seg) =>
        `${formatSrtTime(seg.start).replace(',', '.')} --> ${formatSrtTime(seg.end).replace(',', '.')}\n${seg.text}`
    )
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export function triggerDownload(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function downloadTextFile(
  content: string,
  fileName: string,
  mime = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, fileName);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function detectRtlText(text: string): boolean {
  return /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(text);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

function downsampleToMono(
  audioBuffer: AudioBuffer,
  targetRate: number,
  maxSeconds: number
): { samples: Float32Array; analyzedSeconds: number; truncated: boolean } {
  const truncated = audioBuffer.duration > maxSeconds + 0.5;
  const duration = Math.min(audioBuffer.duration, maxSeconds);
  const sourceLength = Math.floor(audioBuffer.sampleRate * duration);
  const targetLength = Math.max(1, Math.floor(duration * targetRate));
  const channels = audioBuffer.numberOfChannels;
  const output = new Float32Array(targetLength);
  const ratio = sourceLength / targetLength;

  for (let i = 0; i < targetLength; i++) {
    const srcIdx = Math.min(sourceLength - 1, Math.floor(i * ratio));
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      sum += audioBuffer.getChannelData(ch)[srcIdx];
    }
    output[i] = sum / channels;
  }
  return {
    samples: output,
    analyzedSeconds: Math.round(duration),
    truncated,
  };
}

export const FILLER_WORD_REGEX =
  /\b(um+|uh+|er+|ah+|hmm+|you know|i mean|sort of|kind of|matlab|arre|toh basically|actually|basically|literally)\b/gi;

export function stripFillerWords(text: string): string {
  const cleaned = text
    .replace(FILLER_WORD_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[,.;:-]+\s*/, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
  return cleaned || text.trim();
}

export function countFillerWordsInSegments(segments: TranscriptSegment[]): number {
  let count = 0;
  for (const seg of segments) {
    const matches = seg.text.match(FILLER_WORD_REGEX);
    if (matches) count += matches.length;
  }
  return count;
}

export function detectSilenceRegions(
  audioBuffer: AudioBuffer,
  minSilenceSec = 0.45
): SilenceRegion[] {
  const sr = audioBuffer.sampleRate;
  const ch0 = audioBuffer.getChannelData(0);
  const windowSize = Math.max(1, Math.floor(sr * 0.08)); // 80ms RMS window
  const numWindows = Math.floor(ch0.length / windowSize);
  if (numWindows < 4) return [];

  const rmsValues = new Float32Array(numWindows);
  let sumSq = 0;
  for (let w = 0; w < numWindows; w++) {
    const offset = w * windowSize;
    let s = 0;
    for (let i = 0; i < windowSize; i += 2) {
      const v = ch0[offset + i];
      s += v * v;
    }
    const rms = Math.sqrt(s / Math.max(1, Math.floor(windowSize / 2)));
    rmsValues[w] = rms;
    sumSq += rms;
  }

  const meanRms = sumSq / numWindows;
  const threshold = Math.max(0.008, Math.min(0.032, meanRms * 0.28));

  const regions: SilenceRegion[] = [];
  let silentStart: number | null = null;
  for (let w = 0; w < numWindows; w++) {
    const t = (w * windowSize) / sr;
    if (rmsValues[w] < threshold) {
      if (silentStart === null) silentStart = t;
    } else if (silentStart !== null) {
      if (t - silentStart >= minSilenceSec) {
        regions.push({
          start: Number((silentStart + 0.08).toFixed(2)),
          end: Number((t - 0.06).toFixed(2)),
        });
      }
      silentStart = null;
    }
  }
  if (silentStart !== null) {
    const endT = audioBuffer.duration;
    if (endT - silentStart >= minSilenceSec) {
      regions.push({
        start: Number((silentStart + 0.08).toFixed(2)),
        end: Number(endT.toFixed(2)),
      });
    }
  }

  return regions.filter((r) => r.end - r.start >= 0.25);
}

function encodeAudioSliceToMonoWavBase64(
  audioBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
  targetRate: number
): string {
  const sr = audioBuffer.sampleRate;
  const startSample = Math.max(0, Math.floor(startSec * sr));
  const endSample = Math.min(audioBuffer.length, Math.floor(endSec * sr));
  const sourceLength = Math.max(1, endSample - startSample);
  const duration = sourceLength / sr;
  const targetLength = Math.max(1, Math.floor(duration * targetRate));
  const channels = audioBuffer.numberOfChannels;
  const output = new Float32Array(targetLength);
  const ratio = sourceLength / targetLength;

  for (let i = 0; i < targetLength; i++) {
    const srcIdx = Math.min(endSample - 1, startSample + Math.floor(i * ratio));
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      sum += audioBuffer.getChannelData(ch)[srcIdx];
    }
    output[i] = sum / channels;
  }

  const wavBytes = encodeMonoWav(output, targetRate);
  return uint8ToBase64(wavBytes);
}

export async function extractMediaForAnalysis(file: File): Promise<{
  durationSeconds: number;
  analyzedSeconds?: number;
  audioTruncated?: boolean;
  audioBase64?: string;
  audioMimeType?: string;
  audioChunks: Array<{ chunkIndex: number; offsetSeconds: number; durationSeconds: number; audioBase64: string; audioMimeType: string }>;
  silenceRegions: SilenceRegion[];
  frames: Array<{ time: number; data: string; mimeType: string }>;
  thumbnailUrl?: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Could not read this video file.'));
  });

  const durationSeconds = Math.max(1, video.duration || 30);
  const frames: Array<{ time: number; data: string; mimeType: string }> = [];
  let thumbnailUrl: string | undefined;

  const canvas = document.createElement('canvas');
  const maxW = 512;
  const scale = video.videoWidth > 0 ? Math.min(1, maxW / video.videoWidth) : 1;
  canvas.width = Math.max(160, Math.round((video.videoWidth || 640) * scale));
  canvas.height = Math.max(90, Math.round((video.videoHeight || 360) * scale));
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const sampleFracs =
      durationSeconds > 300
        ? [0.06, 0.19, 0.32, 0.45, 0.58, 0.71, 0.84, 0.94]
        : [0.1, 0.28, 0.48, 0.68, 0.86];
    for (const frac of sampleFracs) {
      const targetTime = Math.min(durationSeconds - 0.1, durationSeconds * frac);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1500);
        video.onseeked = () => {
          clearTimeout(timer);
          resolve();
        };
        video.currentTime = Math.max(0, targetTime);
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      if (!thumbnailUrl) thumbnailUrl = dataUrl;
      frames.push({
        time: Math.round(targetTime),
        data: dataUrl.split(',')[1],
        mimeType: 'image/jpeg',
      });
    }
  }

  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(objectUrl);

  // Full-length chunked audio extraction (up to 60 minutes, 240s chunks @ 8kHz mono WAV)
  // plus real RMS silence region detection
  let audioBase64: string | undefined;
  let audioMimeType: string | undefined;
  let analyzedSeconds: number | undefined;
  let audioTruncated = false;
  const audioChunks: Array<{
    chunkIndex: number;
    offsetSeconds: number;
    durationSeconds: number;
    audioBase64: string;
    audioMimeType: string;
  }> = [];
  let silenceRegions: SilenceRegion[] = [];

  try {
    const isMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    // Avoid Android Chrome renderer OOM ("Aw, Snap!") by capping in-RAM decoding on mobile
    const maxBrowserAudioBytes = isMobile ? 40 * 1024 * 1024 : 150 * 1024 * 1024;
    if (file.size <= maxBrowserAudioBytes) {
      const arrayBuf = await file.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const decoded = await audioCtx.decodeAudioData(arrayBuf);

      silenceRegions = detectSilenceRegions(decoded);

      const maxTotalSec = 3600; // 60 minutes full-length support
      const chunkDurationSec = 240; // 4 minutes per chunk
      const totalToAnalyze = Math.min(decoded.duration, maxTotalSec);
      audioTruncated = decoded.duration > maxTotalSec + 1;
      analyzedSeconds = Math.round(totalToAnalyze);

      if (totalToAnalyze <= 260) {
        const targetRate = totalToAnalyze > 110 ? 8000 : 12000;
        const mono = downsampleToMono(decoded, targetRate, 260);
        audioBase64 = uint8ToBase64(encodeMonoWav(mono.samples, targetRate));
        audioMimeType = 'audio/wav';
      } else {
        const numChunks = Math.ceil(totalToAnalyze / chunkDurationSec);
        for (let i = 0; i < numChunks; i++) {
          const startSec = i * chunkDurationSec;
          const endSec = Math.min(totalToAnalyze, startSec + chunkDurationSec);
          const b64 = encodeAudioSliceToMonoWavBase64(decoded, startSec, endSec, 8000);
          audioChunks.push({
            chunkIndex: i,
            offsetSeconds: Math.round(startSec),
            durationSeconds: Math.max(1, Math.round(endSec - startSec)),
            audioBase64: b64,
            audioMimeType: 'audio/wav',
          });
        }
      }

      await audioCtx.close();
    } else {
      audioTruncated = true;
    }
  } catch {
    // Video may have no audio track or browser could not decode container audio
  }

  return {
    durationSeconds,
    analyzedSeconds,
    audioTruncated,
    audioBase64,
    audioMimeType,
    audioChunks,
    silenceRegions,
    frames,
    thumbnailUrl,
  };
}

export async function trackSpeakerFocalCurve(
  videoUrl: string,
  startTime: number,
  endTime: number,
  sampleStepSec = 0.85,
  onProgress?: (pct: number) => void
): Promise<FaceKeyframe[]> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () =>
      reject(new Error('Could not read video frames for auto face-tracking (CORS restriction).'));
  });

  const vw = 240;
  const vh = Math.max(90, Math.round((video.videoHeight || 720) * (vw / (video.videoWidth || 1280))));
  const canvas = document.createElement('canvas');
  canvas.width = vw;
  canvas.height = vh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable for face tracking.');

  type NativeFaceDetector = {
    detect: (src: HTMLCanvasElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
  };
  const FaceDetectorCtor = (
    window as unknown as {
      FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => NativeFaceDetector;
    }
  ).FaceDetector;
  const detector = FaceDetectorCtor
    ? new FaceDetectorCtor({ fastMode: true, maxDetectedFaces: 4 })
    : null;

  const safeStart = Math.max(0, startTime);
  const safeEnd = Math.min(video.duration || endTime, Math.max(safeStart + 1, endTime));
  const times: number[] = [];
  for (let t = safeStart; t <= safeEnd; t += sampleStepSec) {
    times.push(Number(t.toFixed(2)));
  }
  if (times.length === 0) times.push(safeStart);

  const rawPoints: FaceKeyframe[] = [];
  let prevGray: Uint8ClampedArray | null = null;
  let lastFocal = 50;
  let lastLeftX = 26;
  let lastRightX = 74;

  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 900);
      video.onseeked = () => {
        clearTimeout(timer);
        resolve();
      };
      video.currentTime = t;
    });

    ctx.drawImage(video, 0, 0, vw, vh);

    let detectedX: number | null = null;
    let detectedLeftX: number | null = null;
    let detectedRightX: number | null = null;
    let speakerCount = 1;

    if (detector) {
      try {
        const faces = await detector.detect(canvas);
        if (faces.length > 0) {
          const sorted = [...faces].sort(
            (a, b) =>
              b.boundingBox.width * b.boundingBox.height -
              a.boundingBox.width * a.boundingBox.height
          );
          const best = sorted[0];
          detectedX = ((best.boundingBox.x + best.boundingBox.width / 2) / vw) * 100;

          if (sorted.length >= 2) {
            const topTwo = sorted
              .slice(0, 2)
              .map((f) => ((f.boundingBox.x + f.boundingBox.width / 2) / vw) * 100)
              .sort((a, b) => a - b);
            const separation = topTwo[1] - topTwo[0];
            if (separation >= 22) {
              detectedLeftX = topTwo[0];
              detectedRightX = topTwo[1];
              speakerCount = 2;
            }
          }
        }
      } catch {
        // Fall through to skin-tone + motion centroid tracker
      }
    }

    if (detectedX === null || speakerCount < 2) {
      const img = ctx.getImageData(0, 0, vw, vh).data;
      const gray = new Uint8ClampedArray(vw * vh);
      let weightSum = 0;
      let weightedX = 0;
      let leftWeight = 0;
      let leftWeightedX = 0;
      let rightWeight = 0;
      let rightWeightedX = 0;

      // Skin-tone YCbCr-inspired detector + frame-to-frame speaker motion weighting (left & right halves)
      const midX = vw * 0.5;
      for (let y = Math.floor(vh * 0.08); y < Math.floor(vh * 0.78); y += 2) {
        for (let x = 0; x < vw; x += 2) {
          const idx = (y * vw + x) * 4;
          const r = img[idx];
          const g = img[idx + 1];
          const b = img[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          gray[y * vw + x] = lum;

          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          const isSkin = cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && lum > 45;

          const motion = prevGray ? Math.abs(lum - prevGray[y * vw + x]) : 0;
          const w = (isSkin ? 2.4 : 0) + (motion > 14 ? motion * 0.12 : 0);
          if (w > 0) {
            const pctX = (x / vw) * 100;
            weightSum += w;
            weightedX += pctX * w;
            if (x < midX) {
              leftWeight += w;
              leftWeightedX += pctX * w;
            } else {
              rightWeight += w;
              rightWeightedX += pctX * w;
            }
          }
        }
      }
      prevGray = gray;

      if (detectedX === null && weightSum > 35) {
        detectedX = weightedX / weightSum;
      }

      if (speakerCount < 2 && leftWeight > 45 && rightWeight > 45) {
        const lx = leftWeightedX / leftWeight;
        const rx = rightWeightedX / rightWeight;
        const balance = Math.min(leftWeight, rightWeight) / Math.max(leftWeight, rightWeight);
        if (rx - lx >= 24 && balance >= 0.38) {
          detectedLeftX = lx;
          detectedRightX = rx;
          speakerCount = 2;
        }
      }
    }

    const clamped = Math.max(15, Math.min(85, detectedX ?? lastFocal));
    // Smooth EMA so camera pans naturally without jitter
    const smoothed = lastFocal + (clamped - lastFocal) * 0.42;
    lastFocal = smoothed;

    if (detectedLeftX !== null && detectedRightX !== null) {
      const clampedL = Math.max(12, Math.min(46, detectedLeftX));
      const clampedR = Math.max(54, Math.min(88, detectedRightX));
      lastLeftX = lastLeftX + (clampedL - lastLeftX) * 0.45;
      lastRightX = lastRightX + (clampedR - lastRightX) * 0.45;
    }

    rawPoints.push({
      time: t,
      focalX: Number(smoothed.toFixed(1)),
      leftX: Number(lastLeftX.toFixed(1)),
      rightX: Number(lastRightX.toFixed(1)),
      speakerCount,
    });
    onProgress?.(Math.round(((i + 1) / times.length) * 100));
  }

  return rawPoints;
}

export function interpolateFaceFrame(
  curve: FaceKeyframe[] | undefined,
  time: number,
  fallback: number
): { focalX: number; leftX: number; rightX: number; speakerCount: number } {
  const defaultLeft = fallback > 50 ? 25 : Math.max(16, Math.min(40, fallback));
  const defaultRight = fallback > 50 ? Math.max(60, Math.min(84, fallback)) : 75;
  if (!curve || curve.length === 0) {
    return { focalX: fallback, leftX: defaultLeft, rightX: defaultRight, speakerCount: 1 };
  }
  if (time <= curve[0].time) {
    const p = curve[0];
    return {
      focalX: p.focalX,
      leftX: p.leftX ?? defaultLeft,
      rightX: p.rightX ?? defaultRight,
      speakerCount: p.speakerCount ?? 1,
    };
  }
  const last = curve[curve.length - 1];
  if (time >= last.time) {
    return {
      focalX: last.focalX,
      leftX: last.leftX ?? defaultLeft,
      rightX: last.rightX ?? defaultRight,
      speakerCount: last.speakerCount ?? 1,
    };
  }

  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i];
    const b = curve[i + 1];
    if (time >= a.time && time <= b.time) {
      const frac = (time - a.time) / Math.max(0.01, b.time - a.time);
      const axL = a.leftX ?? defaultLeft;
      const bxL = b.leftX ?? defaultLeft;
      const axR = a.rightX ?? defaultRight;
      const bxR = b.rightX ?? defaultRight;
      // Use hysteresis: treat segment as dual-speaker if either bounding keyframe sees 2+ speakers
      const dual = (a.speakerCount ?? 1) >= 2 && (b.speakerCount ?? 1) >= 2
        ? 2
        : (frac < 0.5 ? a.speakerCount ?? 1 : b.speakerCount ?? 1);
      return {
        focalX: a.focalX + (b.focalX - a.focalX) * frac,
        leftX: axL + (bxL - axL) * frac,
        rightX: axR + (bxR - axR) * frac,
        speakerCount: dual,
      };
    }
  }
  return { focalX: fallback, leftX: defaultLeft, rightX: defaultRight, speakerCount: 1 };
}

export function interpolateFocalX(
  curve: FaceKeyframe[] | undefined,
  time: number,
  fallback: number
): number {
  return interpolateFaceFrame(curve, time, fallback).focalX;
}

export async function convertWebmBlobToMp4(webmBlob: Blob): Promise<Blob> {
  const response = await fetch('/api/convert-mp4', {
    method: 'POST',
    headers: { 'Content-Type': 'video/webm' },
    body: webmBlob,
  });
  if (!response.ok) {
    let msg = 'MP4 conversion failed on server.';
    try {
      const errData = await parseApiJson<{ error?: string }>(response, msg);
      if (errData?.error) msg = errData.error;
    } catch (parseErr) {
      if (parseErr instanceof Error) msg = parseErr.message;
    }
    throw new Error(msg);
  }
  return response.blob();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function extractGradientStops(gradientText?: string): string[] {
  if (!gradientText) return [];
  const matches = gradientText.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g);
  return matches && matches.length >= 2 ? matches : [];
}

function parseBorderStyle(boxBorder?: string): { width: number; color: string } | null {
  if (!boxBorder) return null;
  const widthMatch = boxBorder.match(/(\d+(?:\.\d+)?)px/);
  const colorMatch = boxBorder.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/);
  if (!widthMatch || !colorMatch) return null;
  return { width: parseFloat(widthMatch[1]), color: colorMatch[0] };
}

function parseGlowShadow(textShadow?: string): { color: string; blur: number; ox: number; oy: number } | null {
  if (!textShadow) return null;
  const first = textShadow.split(',')[0].trim();
  const colorMatch = first.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/);
  const pxMatches = first.match(/-?\d+(?:\.\d+)?px/g);
  if (!colorMatch || !pxMatches || pxMatches.length < 2) return null;
  return {
    color: colorMatch[0],
    ox: parseFloat(pxMatches[0]) || 0,
    oy: parseFloat(pxMatches[1]) || 0,
    blur: pxMatches[2] ? parseFloat(pxMatches[2]) || 0 : 0,
  };
}

export async function ensureCaptionFontLoaded(style: CaptionStyle): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    const primaryFont = style.fontFamily.split(',')[0].trim();
    const spec = `${style.italic ? 'italic ' : ''}${style.fontWeight} ${Math.round(style.fontSize * 1.8)}px ${primaryFont}`;
    await Promise.race([
      document.fonts.load(spec),
      new Promise((resolve) => setTimeout(resolve, 1800)),
    ]);
  } catch {
    // Proceed with whatever font is loaded
  }
}

export function drawCaptionOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  style: CaptionStyle,
  segmentProgress: number,
  isRtl = false
) {
  if (!text.trim()) return;
  const scaleFactor = width / 360;
  const fontSize = Math.round(style.fontSize * scaleFactor * 0.92);
  const effectiveRtl = isRtl || detectRtlText(text);
  const rawText = style.uppercase && !effectiveRtl ? text.toUpperCase() : text;
  const words = rawText.split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const p = Math.max(0, Math.min(1, segmentProgress));
  const enter = Math.min(1, p * 4);
  const easeOut = 1 - Math.pow(1 - enter, 3);
  const activeWordIdx = Math.min(
    words.length - 1,
    Math.floor(Math.max(0, p) * words.length)
  );

  // Typewriter reveals words progressively
  const visibleWords =
    style.animation === 'typewriter'
      ? words.slice(0, Math.max(1, Math.ceil(Math.min(1, p * 1.4) * words.length)))
      : words;

  ctx.save();
  ctx.direction = effectiveRtl ? 'rtl' : 'ltr';

  const baseY =
    style.position === 'top'
      ? height * 0.18
      : style.position === 'center'
        ? height * 0.52
        : height * 0.78;

  // Match all 24 CSS animations on Canvas 2D
  let tx = 0;
  let ty = 0;
  let sx = 1;
  let sy = 1;
  let rotRad = ((style.tiltDeg || 0) * Math.PI) / 180;
  let skewX = 0;
  let alpha = 1;
  let blurPx = 0;
  let isGlitch = false;
  let brightnessBoost = 1;

  switch (style.animation) {
    case 'pop-bounce':
    case 'highlight-box': {
      const s =
        p < 0.18
          ? 0.85 + 0.25 * (p / 0.18)
          : 1 + Math.max(0, 0.1 * (1 - (p - 0.18) * 4));
      sx = s;
      sy = s;
      break;
    }
    case 'slam-in': {
      const s = 1.48 - 0.48 * easeOut;
      sx = s;
      sy = s;
      alpha = enter;
      break;
    }
    case 'slide-up':
    case 'fade-rise':
    case 'karaoke-sweep': {
      ty = (1 - easeOut) * 28 * scaleFactor;
      alpha = enter;
      break;
    }
    case 'slide-left': {
      tx = (1 - easeOut) * 42 * scaleFactor;
      alpha = enter;
      break;
    }
    case 'slide-right': {
      tx = -(1 - easeOut) * 42 * scaleFactor;
      alpha = enter;
      break;
    }
    case 'elastic-drop': {
      const bounce =
        enter < 1 ? Math.sin(enter * Math.PI * 1.35) * (1 - enter) * 0.45 : 0;
      ty = (-(1 - easeOut) + bounce) * 34 * scaleFactor;
      alpha = enter;
      break;
    }
    case 'zoom-pulse': {
      const s = 0.96 + Math.sin(p * Math.PI * 2) * 0.06;
      sx = s;
      sy = s;
      break;
    }
    case 'heartbeat': {
      const beat = Math.max(
        0,
        Math.sin(p * Math.PI * 4) * (p < 0.55 ? 0.11 : 0.02)
      );
      sx = 1 + beat;
      sy = 1 + beat;
      break;
    }
    case 'flip-y': {
      const cos = Math.cos((1 - easeOut) * (Math.PI / 2));
      sx = Math.max(0.08, cos);
      alpha = Math.max(0.25, easeOut);
      break;
    }
    case 'flip-x': {
      const cos = Math.cos((1 - easeOut) * (Math.PI / 2));
      sy = Math.max(0.08, cos);
      alpha = Math.max(0.25, easeOut);
      break;
    }
    case 'rotate-snap': {
      rotRad += Math.sin(p * Math.PI * 2) * 0.06;
      const s = 0.98 + Math.sin(p * Math.PI * 2) * 0.04;
      sx = s;
      sy = s;
      break;
    }
    case 'wave-float': {
      ty = Math.sin(p * Math.PI * 2) * 6 * scaleFactor;
      rotRad += Math.sin(p * Math.PI * 2) * 0.02;
      break;
    }
    case 'swing-pendulum': {
      rotRad += Math.sin(p * Math.PI * 2) * 0.07;
      break;
    }
    case 'glow-pulse':
    case 'shimmer-sweep': {
      brightnessBoost = 1 + Math.sin(p * Math.PI * 2) * 0.28;
      const s = 0.99 + Math.sin(p * Math.PI * 2) * 0.03;
      sx = s;
      sy = s;
      break;
    }
    case 'blur-focus': {
      blurPx = (1 - easeOut) * 10 * scaleFactor;
      alpha = Math.max(0.2, enter);
      const s = 1.06 - 0.06 * easeOut;
      sx = s;
      sy = s;
      break;
    }
    case 'skew-dash': {
      tx = -(1 - easeOut) * 34 * scaleFactor;
      skewX = -0.32 * (1 - easeOut) - 0.06;
      alpha = enter;
      break;
    }
    case 'shake-impact': {
      if (p < 0.35) {
        tx = Math.sin(p * 65) * 4 * scaleFactor;
        ty = Math.cos(p * 52) * 2.5 * scaleFactor;
      }
      break;
    }
    case 'glitch-rgb': {
      isGlitch = p > 0.16 && p < 0.3;
      if (isGlitch) {
        tx = Math.sin(p * 120) * 4 * scaleFactor;
        skewX = -0.1;
      }
      break;
    }
    case 'track-breathe': {
      sx = 0.97 + Math.sin(p * Math.PI * 2) * 0.04;
      break;
    }
    default:
      break;
  }

  ctx.translate(width / 2 + tx, baseY + ty);
  if (rotRad) ctx.rotate(rotRad);
  if (skewX) ctx.transform(1, 0, skewX, 1, 0, 0);
  ctx.scale(sx, sy);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (blurPx > 0.4) {
    ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
  }

  ctx.font = `${style.italic ? 'italic ' : ''}${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Wrap into up to 2–3 lines cleanly
  const maxWidth = width * 0.82;
  const lines: string[][] = [];
  let currentLine: string[] = [];
  for (const word of visibleWords) {
    const testStr = [...currentLine, word].join(' ');
    if (ctx.measureText(testStr).width > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [word];
    } else {
      currentLine.push(word);
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  const lineHeight = fontSize * 1.24;
  const blockH = lines.length * lineHeight;
  let maxLineW = 0;
  for (const l of lines) {
    maxLineW = Math.max(maxLineW, ctx.measureText(l.join(' ')).width);
  }

  // Background plate + optional border
  if (style.backgroundColor) {
    const padX = 18 * scaleFactor;
    const padY = 10 * scaleFactor;
    const rad = parseInt(style.backgroundRadius || '6', 10) * scaleFactor;
    ctx.fillStyle = style.backgroundColor;
    drawRoundedRect(
      ctx,
      -maxLineW / 2 - padX,
      -blockH / 2 - padY,
      maxLineW + padX * 2,
      blockH + padY * 2,
      rad
    );
    ctx.fill();

    const parsedBorder = parseBorderStyle(style.boxBorder);
    if (parsedBorder) {
      ctx.strokeStyle = parsedBorder.color;
      ctx.lineWidth = parsedBorder.width * scaleFactor;
      ctx.stroke();
    }
  }

  // Optional bottom underline rule
  if (style.underlineColor) {
    ctx.fillStyle = style.underlineColor;
    const ruleW = Math.max(40, maxLineW + 12 * scaleFactor);
    ctx.fillRect(-ruleW / 2, blockH / 2 + 4 * scaleFactor, ruleW, 3.5 * scaleFactor);
  }

  const gradientStops = extractGradientStops(style.gradientText);
  const parsedShadow = parseGlowShadow(style.textShadow);
  const spaceW = ctx.measureText(' ').width;

  let runningWordIdx = 0;
  lines.forEach((lineWords, lIdx) => {
    const wordWidths = lineWords.map((w) => ctx.measureText(w).width);
    const totalW =
      wordWidths.reduce((sum, w) => sum + w, 0) + spaceW * Math.max(0, lineWords.length - 1);
    const y = -blockH / 2 + lineHeight * (lIdx + 0.5);

    // For RTL scripts, place words right-to-left while keeping logical word index order
    const orderedItems = lineWords.map((word, idx) => ({
      word,
      w: wordWidths[idx],
      logicalIdx: runningWordIdx + idx,
    }));
    const renderItems = effectiveRtl ? [...orderedItems].reverse() : orderedItems;

    let cursorX = -totalW / 2;
    for (const item of renderItems) {
      const isCurrent = item.logicalIdx === activeWordIdx;
      const isPast = item.logicalIdx < activeWordIdx;
      const centerX = cursorX + item.w / 2;

      if (style.animation === 'highlight-box' && isCurrent) {
        ctx.fillStyle = style.highlightColor;
        drawRoundedRect(
          ctx,
          cursorX - 6 * scaleFactor,
          y - fontSize * 0.56,
          item.w + 12 * scaleFactor,
          fontSize * 1.12,
          6 * scaleFactor
        );
        ctx.fill();
      }

      if (isGlitch) {
        ctx.fillStyle = 'rgba(239,68,68,0.85)';
        ctx.fillText(item.word, centerX + 4 * scaleFactor, y);
        ctx.fillStyle = 'rgba(56,189,248,0.85)';
        ctx.fillText(item.word, centerX - 4 * scaleFactor, y);
      }

      if (style.strokeColor && style.strokeWidth) {
        ctx.strokeStyle = style.strokeColor;
        ctx.lineWidth = style.strokeWidth * scaleFactor * 2;
        ctx.lineJoin = 'round';
        ctx.strokeText(item.word, centerX, y);
      }

      if (gradientStops.length >= 2 && style.animation !== 'highlight-box') {
        const textGrad = ctx.createLinearGradient(
          cursorX,
          y - fontSize / 2,
          cursorX + item.w,
          y + fontSize / 2
        );
        gradientStops.forEach((col, i) => {
          textGrad.addColorStop(i / (gradientStops.length - 1), col);
        });
        ctx.fillStyle = textGrad;
      } else if (style.animation === 'karaoke-sweep') {
        ctx.fillStyle = isCurrent || isPast ? style.highlightColor : style.textColor;
      } else if (style.animation === 'highlight-box') {
        ctx.fillStyle = isCurrent ? '#09090B' : style.textColor;
      } else if (isCurrent && style.isWordByWord) {
        ctx.fillStyle = style.highlightColor;
      } else {
        ctx.fillStyle = style.textColor;
      }

      if (parsedShadow) {
        ctx.shadowColor = parsedShadow.color;
        ctx.shadowBlur =
          Math.max(4, parsedShadow.blur * scaleFactor) * brightnessBoost;
        ctx.shadowOffsetX = parsedShadow.ox * scaleFactor;
        ctx.shadowOffsetY = parsedShadow.oy * scaleFactor;
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.shadowOffsetY = 3 * scaleFactor;
      }

      ctx.fillText(item.word, centerX, y);
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      cursorX += item.w + spaceW;
    }

    runningWordIdx += lineWords.length;
  });

  ctx.filter = 'none';
  ctx.restore();
}

export async function exportVerticalClip({
  videoUrl,
  startTime,
  endTime,
  focalX,
  faceCurve,
  captionStyle,
  segments,
  dualSegments,
  dubAudioUrl,
  isRtl = false,
  layoutMode = 'crop',
  autoZoom = false,
  hookBanner = '',
  originalVolume = 1,
  dubVolume = 1,
  format = 'mp4',
  brandKit,
  silenceRegions,
  skipSilence = false,
  removeFillers = false,
  emojiPopups = false,
  autoSplitDual = true,
  showCaptions = true,
  onProgress,
  onStatus,
}: {
  videoUrl: string;
  startTime: number;
  endTime: number;
  focalX: number;
  faceCurve?: FaceKeyframe[];
  captionStyle: CaptionStyle;
  segments: TranscriptSegment[];
  dualSegments?: TranscriptSegment[];
  dubAudioUrl?: string;
  isRtl?: boolean;
  layoutMode?: 'crop' | 'blur' | 'split';
  autoZoom?: boolean;
  hookBanner?: string;
  originalVolume?: number;
  dubVolume?: number;
  format?: ExportFormat;
  brandKit?: BrandKit;
  silenceRegions?: SilenceRegion[];
  skipSilence?: boolean;
  removeFillers?: boolean;
  emojiPopups?: boolean;
  autoSplitDual?: boolean;
  showCaptions?: boolean;
  onProgress?: (pct: number) => void;
  onStatus?: (msg: string) => void;
}): Promise<{ blobUrl: string; ext: string }> {
  if (showCaptions) {
    onStatus?.('Loading caption fonts...');
    await ensureCaptionFontLoaded(captionStyle);
  }

  let brandLogoImg: HTMLImageElement | null = null;
  if (brandKit?.enabled && brandKit.logoDataUrl) {
    try {
      brandLogoImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = brandKit.logoDataUrl as string;
      });
    } catch {
      brandLogoImg = null;
    }
  }

  const width = 720;
  const height = 1280;
  const safeStart = Math.max(0, startTime);
  const safeEnd = Math.max(safeStart + 2, endTime);
  const duration = Math.max(2, Math.min(60, safeEnd - safeStart));
  const clampedEnd = safeStart + duration;

  const activeSilences =
    skipSilence && silenceRegions?.length
      ? silenceRegions.filter((r) => r.end > safeStart && r.start < clampedEnd)
      : [];

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.src = videoUrl;
  video.playsInline = true;
  video.muted = !dubAudioUrl && originalVolume <= 0.01;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () =>
      reject(
        new Error('Video cannot be exported directly due to CORS or codec restrictions.')
      );
  });

  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1500);
    video.onseeked = () => {
      clearTimeout(timer);
      resolve();
    };
    video.currentTime = safeStart;
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const canvasStream = canvas.captureStream(30);
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();

  let dubAudio: HTMLAudioElement | null = null;
  try {
    const vidSource = audioCtx.createMediaElementSource(video);
    const origGain = audioCtx.createGain();
    origGain.gain.value = dubAudioUrl ? Math.max(0, Math.min(1, originalVolume)) : 1;
    vidSource.connect(origGain);
    origGain.connect(dest);

    if (dubAudioUrl) {
      dubAudio = new Audio(dubAudioUrl);
      dubAudio.crossOrigin = 'anonymous';
      const dubSource = audioCtx.createMediaElementSource(dubAudio);
      const dGain = audioCtx.createGain();
      dGain.gain.value = Math.max(0, Math.min(1.2, dubVolume));
      dubSource.connect(dGain);
      dGain.connect(dest);
    }

    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) canvasStream.addTrack(audioTrack);
  } catch {
    // Proceed with video-only track if audio muxing fails
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';

  const recorder = mimeType
    ? new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 3_500_000 })
    : new MediaRecorder(canvasStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
  });

  onStatus?.(format === 'mp4' ? 'Rendering 9:16 video frames...' : 'Rendering 9:16 WebM clip...');
  recorder.start(100);
  await audioCtx.resume();
  await video.play();
  if (dubAudio) {
    dubAudio.currentTime = 0;
    await dubAudio.play().catch(() => {});
  }

  const accentHex =
    brandKit?.enabled && brandKit.accentColor ? brandKit.accentColor : '#FF5733';

  const renderFrame = () => {
    if (video.paused || video.ended || video.currentTime >= clampedEnd) {
      if (recorder.state === 'recording') recorder.stop();
      video.pause();
      if (dubAudio) dubAudio.pause();
      return;
    }

    // Auto-skip silent dead air during export (when not using dubbed voiceover)
    if (activeSilences.length > 0 && !dubAudioUrl) {
      const hit = activeSilences.find(
        (r) => video.currentTime >= r.start && video.currentTime < r.end - 0.08
      );
      if (hit) {
        video.currentTime = Math.min(clampedEnd, hit.end);
        requestAnimationFrame(renderFrame);
        return;
      }
    }

    const curT = video.currentTime;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const elapsed = curT - safeStart;
    const punchZoom = autoZoom && Math.floor(elapsed / 3.5) % 2 === 1 ? 1.12 : 1;
    const face = interpolateFaceFrame(faceCurve, curT, focalX);
    const dynamicFocalX = face.focalX;
    const isAutoSplitActive =
      layoutMode === 'split' || (autoSplitDual && face.speakerCount >= 2);

    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, height);

    if (!isAutoSplitActive && layoutMode === 'blur') {
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.5)';
      const bgScale = Math.max(width / vw, height / vh) * 1.15;
      const bw = vw * bgScale;
      const bh = vh * bgScale;
      ctx.drawImage(video, (width - bw) / 2, (height - bh) / 2, bw, bh);
      ctx.restore();

      const fitW = width * 0.96 * punchZoom;
      const fitH = (vh / vw) * fitW;
      ctx.drawImage(video, (width - fitW) / 2, (height - fitH) / 2, fitW, fitH);
    } else if (isAutoSplitActive) {
      const halfH = height / 2;
      const splitSrcW = Math.min(vw, (vh * width) / halfH);
      const topTargetX = face.speakerCount >= 2 ? face.leftX : dynamicFocalX;
      const botTargetX =
        face.speakerCount >= 2
          ? face.rightX
          : dynamicFocalX > 50
            ? 24
            : 76;
      const topSx = Math.max(0, Math.min(vw - splitSrcW, (topTargetX / 100) * vw - splitSrcW / 2));
      ctx.drawImage(video, topSx, 0, splitSrcW, vh, 0, 0, width, halfH);
      const botSx = Math.max(0, Math.min(vw - splitSrcW, (botTargetX / 100) * vw - splitSrcW / 2));
      ctx.drawImage(video, botSx, 0, splitSrcW, vh, 0, halfH, width, halfH);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(0, halfH - 2, width, 4);
    } else {
      const targetAspect = width / height;
      const baseCropW = Math.min(vw, vh * targetAspect);
      const baseCropH = Math.min(vh, vw / targetAspect);
      const cropW = baseCropW / punchZoom;
      const cropH = baseCropH / punchZoom;
      const maxOffsetX = Math.max(0, vw - cropW);
      const sx = Math.max(0, Math.min(maxOffsetX, (dynamicFocalX / 100) * vw - cropW / 2));
      const sy = Math.max(0, (vh - cropH) / 2);
      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, width, height);
    }

    // Subtle legibility scrim
    const grad = ctx.createLinearGradient(0, height * 0.6, 0, height);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.68)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.6, width, height * 0.4);

    // Optional Brand Kit Watermark (Logo + Handle)
    if (brandKit?.enabled && (brandLogoImg || brandKit.handle.trim())) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, Math.min(1, brandKit.opacity));
      const pad = 28;
      const logoSize = brandLogoImg ? 48 : 0;
      const label = brandKit.handle.trim();
      ctx.font = '600 22px "DM Sans", sans-serif';
      const textW = label ? ctx.measureText(label).width : 0;
      const totalW = logoSize + (logoSize && label ? 10 : 0) + textW;
      const boxH = Math.max(logoSize, 32);

      const x =
        brandKit.position === 'top-left' || brandKit.position === 'bottom-left'
          ? pad
          : width - pad - totalW;
      const y =
        brandKit.position === 'top-left' || brandKit.position === 'top-right'
          ? 28
          : height - pad - boxH - 18;

      if (brandLogoImg) {
        ctx.drawImage(brandLogoImg, x, y + (boxH - logoSize) / 2, logoSize, logoSize);
      }
      if (label) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = 6;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + (logoSize ? logoSize + 10 : 0), y + boxH / 2);
      }
      ctx.restore();
    }

    // Optional top Viral Hook Banner
    if (hookBanner.trim()) {
      ctx.save();
      ctx.font = '700 32px "Bricolage Grotesque", sans-serif';
      const label = hookBanner.trim().toUpperCase();
      const textW = Math.min(width - 96, ctx.measureText(label).width);
      const boxW = textW + 48;
      const boxH = 58;
      const bx = (width - boxW) / 2;
      const by = 88;
      ctx.fillStyle = accentHex;
      drawRoundedRect(ctx, bx, by, boxW, boxH, 10);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, width / 2, by + boxH / 2, width - 84);
      ctx.restore();
    }

    const seg = showCaptions
      ? segments.find((s) => curT >= s.start - 0.12 && curT <= s.end + 0.12)
      : undefined;
    if (seg) {
      const displayText = removeFillers ? stripFillerWords(seg.text) : seg.text;
      const segProg = (curT - seg.start) / Math.max(0.2, seg.end - seg.start);

      if (emojiPopups) {
        const hit = matchKeywordEmoji(displayText);
        if (hit) {
          ctx.save();
          const enter = Math.min(1, segProg * 5);
          const popScale =
            enter < 0.7 ? (enter / 0.7) * 1.25 : 1.25 - ((enter - 0.7) / 0.3) * 0.25;
          const floatY = Math.sin(segProg * Math.PI * 2) * 8;
          const baseEmojiY =
            captionStyle.position === 'top'
              ? height * 0.28
              : captionStyle.position === 'center'
                ? height * 0.42
                : height * 0.67;
          ctx.translate(width / 2, baseEmojiY + floatY);
          ctx.scale(popScale, popScale);
          ctx.font = '86px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 18;
          ctx.fillText(hit.emoji, 0, 0);
          ctx.restore();
        }
      }

      drawCaptionOnCanvas(ctx, width, height, displayText, captionStyle, segProg, isRtl);

      if (dualSegments && dualSegments.length > 0) {
        const secondary = dualSegments.find((s) => curT >= s.start && curT <= s.end);
        const secText = secondary
          ? removeFillers
            ? stripFillerWords(secondary.text)
            : secondary.text
          : '';
        if (secText && secText !== displayText) {
          ctx.save();
          ctx.font = '600 26px "DM Sans", "Noto Sans Devanagari", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const sy =
            captionStyle.position === 'top'
              ? height * 0.25
              : captionStyle.position === 'center'
                ? height * 0.6
                : height * 0.86;
          ctx.fillStyle = 'rgba(0,0,0,0.72)';
          const sw = Math.min(width - 80, ctx.measureText(secText).width + 32);
          drawRoundedRect(ctx, (width - sw) / 2, sy - 20, sw, 40, 8);
          ctx.fill();
          ctx.fillStyle = '#F4F4F5';
          ctx.fillText(secText, width / 2, sy, width - 100);
          ctx.restore();
        }
      }
    }

    const maxPct = format === 'mp4' ? 84 : 99;
    onProgress?.(Math.min(maxPct, Math.round((elapsed / duration) * maxPct)));
    requestAnimationFrame(renderFrame);
  };

  requestAnimationFrame(renderFrame);
  const webmBlob = await done;
  await audioCtx.close().catch(() => {});

  if (format === 'mp4') {
    onProgress?.(88);
    onStatus?.('Encoding H.264 MP4 via FFmpeg...');
    try {
      const mp4Blob = await convertWebmBlobToMp4(webmBlob);
      onProgress?.(100);
      onStatus?.('MP4 ready to download');
      return { blobUrl: URL.createObjectURL(mp4Blob), ext: 'mp4' };
    } catch {
      onProgress?.(100);
      onStatus?.('MP4 encoder unavailable — downloaded WebM');
      return { blobUrl: URL.createObjectURL(webmBlob), ext: 'webm' };
    }
  }

  onProgress?.(100);
  onStatus?.('Ready to download');
  return { blobUrl: URL.createObjectURL(webmBlob), ext: 'webm' };
}
