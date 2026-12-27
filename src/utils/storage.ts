import { DubTrack, VideoProject } from '../types';

const DB_NAME = 'clippeak_studio_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_BLOBS = 'media_blobs';
const STORE_DUBS = 'dub_tracks';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_DUBS)) {
        db.createObjectStore(STORE_DUBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota/privacy mode failures
  }
}

export async function loadMediaBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function saveProjectToDb(project: VideoProject): Promise<void> {
  try {
    const db = await openDb();
    const clone: VideoProject = { ...project, localVideoUrl: undefined };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(clone);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore persistence error
  }
}

export async function loadAllProjectsFromDb(): Promise<VideoProject[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<VideoProject[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as VideoProject[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    // Hydrate local blob URLs for uploaded videos
    const hydrated: VideoProject[] = [];
    for (const p of rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 12)) {
      if (p.sourceType === 'upload') {
        const blob = await loadMediaBlob(`video:${p.id}`);
        if (blob) {
          hydrated.push({ ...p, localVideoUrl: URL.createObjectURL(blob) });
          continue;
        }
      }
      hydrated.push(p);
    }
    return hydrated;
  } catch {
    return [];
  }
}

export async function saveDubTrackToDb(clipId: string, dub: DubTrack): Promise<void> {
  try {
    const db = await openDb();
    const key = `${clipId}::${dub.targetLanguageCode}`;
    const serializable = { ...dub, audioUrl: '' };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DUBS, 'readwrite');
      tx.objectStore(STORE_DUBS).put(serializable, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore persistence error
  }
}

export async function loadAllDubTracksFromDb(): Promise<
  Record<string, Record<string, DubTrack>>
> {
  try {
    const db = await openDb();
    const result: Record<string, Record<string, DubTrack>> = {};
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DUBS, 'readonly');
      const req = tx.objectStore(STORE_DUBS).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const key = String(cursor.key);
        const [clipId, langCode] = key.split('::');
        const dub = cursor.value as DubTrack;
        if (clipId && langCode && dub.audioBase64) {
          const binary = atob(dub.audioBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          const url = URL.createObjectURL(
            new Blob([bytes], { type: dub.mimeType || 'audio/wav' })
          );
          if (!result[clipId]) result[clipId] = {};
          result[clipId][langCode] = { ...dub, audioUrl: url };
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return {};
  }
}

const BRAND_KIT_KEY = 'clippeak_brand_kit_v1';

export const DEFAULT_BRAND_KIT = {
  handle: '',
  logoDataUrl: undefined as string | undefined,
  opacity: 0.85,
  position: 'top-right' as const,
  accentColor: '#FF5733',
  enabled: true,
};

export function loadBrandKit() {
  try {
    const raw = localStorage.getItem(BRAND_KIT_KEY);
    if (!raw) return DEFAULT_BRAND_KIT;
    const parsed = JSON.parse(raw);
    return {
      handle: typeof parsed.handle === 'string' ? parsed.handle : '',
      logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : undefined,
      opacity:
        typeof parsed.opacity === 'number'
          ? Math.max(0.2, Math.min(1, parsed.opacity))
          : 0.85,
      position:
        parsed.position === 'top-left' ||
        parsed.position === 'top-right' ||
        parsed.position === 'bottom-left' ||
        parsed.position === 'bottom-right'
          ? parsed.position
          : 'top-right',
      accentColor:
        typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(parsed.accentColor)
          ? parsed.accentColor
          : '#FF5733',
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
    };
  } catch {
    return DEFAULT_BRAND_KIT;
  }
}

export function saveBrandKit(kit: {
  handle: string;
  logoDataUrl?: string;
  opacity: number;
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  accentColor: string;
  enabled: boolean;
}) {
  try {
    localStorage.setItem(BRAND_KIT_KEY, JSON.stringify(kit));
  } catch {
    // Ignore quota issues with large logos
  }
}

