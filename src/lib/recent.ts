// Fichiers récents (navigateurs Chromium) : les poignées d'accès fournies par le sélecteur de fichiers,
// le glisser-déposer ou « Ouvrir avec » sont gardées dans IndexedDB, sur cet appareil uniquement,
// avec les derniers filtres appliqués. Rien n'est copié : le fichier est relu sur le disque à la réouverture.

import type { LevelKey } from './types';
import type { WhenInput } from './view';

/** Filtres mémorisés pour un fichier. */
export interface ViewerState {
  query: string;
  regex: boolean;
  source: string;
  levels: Record<LevelKey, boolean>;
  /** Jours et heures, ID d'événements Windows. */
  when?: WhenInput;
  eventIds?: string[];
  /** Période zoomée sur la frise (propre à ce fichier). */
  period?: [number, number] | null;
  /** Lignes épinglées et leur note. */
  pins?: [number, string][];
}

export interface RecentFile {
  key: string;
  name: string;
  size: number;
  lastModified: number;
  openedAt: number;
  handle: FileSystemFileHandle;
  state?: ViewerState;
}

/** API d'accès aux fichiers, absente des types standard de TypeScript. */
type PickerWindow = Window & { showOpenFilePicker?: (o?: { multiple?: boolean }) => Promise<FileSystemFileHandle[]> };
type PermHandle = FileSystemFileHandle & {
  queryPermission?: (o: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: 'read' }) => Promise<PermissionState>;
};

const DB = 'logfern';
const STORE = 'recent';
const MAX = 8;

export const fileKey = (f: { name: string; size: number; lastModified: number }) => f.name + '|' + f.size + '|' + f.lastModified;

/** Vrai si le navigateur sait rouvrir un fichier plus tard (sélecteur natif + IndexedDB). */
export function canPick(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined' && typeof (window as PickerWindow).showOpenFilePicker === 'function';
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'key' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

/** Les plus récents d'abord. Renvoie une liste vide si le stockage est indisponible. */
export async function listRecent(): Promise<RecentFile[]> {
  if (!canPick()) return [];
  try {
    const all = await tx<RecentFile[]>('readonly', (s) => s.getAll());
    return all.sort((a, b) => b.openedAt - a.openedAt).slice(0, MAX);
  } catch { return []; }
}

export async function addRecent(file: File, handle: FileSystemFileHandle, state?: ViewerState): Promise<void> {
  if (!canPick()) return;
  try {
    const rec: RecentFile = { key: fileKey(file), name: file.name, size: file.size, lastModified: file.lastModified, openedAt: Date.now(), handle, state };
    // Une seule entrée par nom de fichier : la version la plus récente remplace l'ancienne
    const all = await tx<RecentFile[]>('readonly', (s) => s.getAll());
    for (const old of all) if (old.name === file.name && old.key !== rec.key) await tx('readwrite', (s) => s.delete(old.key));
    await tx('readwrite', (s) => s.put(rec));
    const rest = (await tx<RecentFile[]>('readonly', (s) => s.getAll())).sort((a, b) => b.openedAt - a.openedAt).slice(MAX);
    for (const old of rest) await tx('readwrite', (s) => s.delete(old.key));
  } catch { /* stockage indisponible : pas de liste de fichiers récents */ }
}

export async function saveState(key: string, state: ViewerState): Promise<void> {
  if (!canPick()) return;
  try {
    const rec = await tx<RecentFile | undefined>('readonly', (s) => s.get(key));
    if (rec) await tx('readwrite', (s) => s.put({ ...rec, state }));
  } catch { /* ignoré */ }
}

export async function clearRecent(): Promise<void> {
  try { await tx('readwrite', (s) => s.clear()); } catch { /* ignoré */ }
}

/** Relit un fichier récent ; demande l'autorisation si besoin. Renvoie null si elle est refusée ou si le fichier a disparu. */
export async function readRecent(r: RecentFile): Promise<File | null> {
  const h = r.handle as PermHandle;
  try {
    let perm = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted';
    if (perm !== 'granted') perm = (await h.requestPermission?.({ mode: 'read' })) ?? 'denied';
    if (perm !== 'granted') return null;
    return await h.getFile();
  } catch { return null; }
}

export interface Picked { file: File; handle: FileSystemFileHandle }

/** Ouvre le sélecteur de fichiers natif. Renvoie une liste vide si l'utilisateur annule. */
export async function pickFiles(): Promise<Picked[]> {
  try {
    const handles = await (window as PickerWindow).showOpenFilePicker!({ multiple: true });
    return await Promise.all(handles.map(async (handle) => ({ file: await handle.getFile(), handle })));
  } catch { return []; }
}

/** Extensions considérées comme des journaux à l'ouverture d'un dossier. */
const LOG_FILE = /\.(log|txt|out|err|json|jsonl|ndjson|csv|tsv|xml|evtx|gz)(\.\d+)?$|\.log\.[\w-]+$/i;

/** Vrai si le navigateur sait ouvrir un dossier entier. */
export function canPickFolder(): boolean {
  return canPick() && typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/** Ouvre un dossier et renvoie ses fichiers de log (premier niveau, 20 au plus, par nom). null si l'utilisateur annule. */
export async function pickFolder(max = 20): Promise<Picked[] | null> {
  try {
    const dir = await (window as unknown as { showDirectoryPicker: () => Promise<{ values: () => AsyncIterable<FileSystemHandle> }> }).showDirectoryPicker();
    const handles: FileSystemFileHandle[] = [];
    for await (const h of dir.values()) if (h.kind === 'file' && LOG_FILE.test(h.name)) handles.push(h as FileSystemFileHandle);
    handles.sort((a, b) => a.name.localeCompare(b.name));
    return await Promise.all(handles.slice(0, max).map(async (handle) => ({ file: await handle.getFile(), handle })));
  } catch { return null; }
}

/** Poignées des fichiers déposés (à appeler pendant l'événement `drop`). */
export function droppedHandles(dt: DataTransfer | null): Promise<(FileSystemFileHandle | undefined)[]> {
  const items = Array.from(dt?.items ?? []).filter((i) => i.kind === 'file');
  return Promise.all(items.map(async (i) => {
    const get = (i as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }).getAsFileSystemHandle;
    if (!get) return undefined;
    try { const h = await get.call(i); return h && h.kind === 'file' ? (h as FileSystemFileHandle) : undefined; } catch { return undefined; }
  }));
}
