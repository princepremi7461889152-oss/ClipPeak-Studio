import { parseApiJson } from './api';

export type CobaltQuality = '720' | '1080' | '480' | '360';
export type CobaltDownloadMode = 'auto' | 'audio';

export interface CobaltPickerItem {
  type: string;
  url: string;
  thumb?: string;
  filename: string;
}

export type CobaltDownloadResult =
  | { status: 'redirect' | 'tunnel'; url: string; filename: string }
  | { status: 'picker'; items: CobaltPickerItem[] };

export async function requestCobaltDownload(params: {
  url: string;
  videoQuality?: CobaltQuality;
  downloadMode?: CobaltDownloadMode;
  audioFormat?: 'mp3' | 'wav' | 'opus';
}): Promise<CobaltDownloadResult> {
  const response = await fetch('/api/cobalt/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: params.url,
      videoQuality: params.videoQuality || '720',
      downloadMode: params.downloadMode || 'auto',
      audioFormat: params.audioFormat || 'mp3',
    }),
  });

  const data = await parseApiJson<
    CobaltDownloadResult & { error?: string; status?: string }
  >(response, 'Cobalt video download failed.');

  if (!response.ok) {
    throw new Error(data.error || 'Cobalt video download failed.');
  }

  return data;
}

export async function copyVideoLink(url: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const input = document.createElement('textarea');
    input.value = url;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    return true;
  } catch {
    return false;
  }
}

export async function shareVideoLink(
  url: string,
  title?: string
): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: title || 'Download video',
        url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
      // Fall through to clipboard copy if share sheet is blocked inside iframe
    }
  }

  await copyVideoLink(url);
  return 'copied';
}

export function triggerExternalDownload(url: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noreferrer';
  anchor.target = '_blank';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
