// Chargement d'un fichier ou d'un texte collé → données prêtes à afficher.
// Tout se passe dans le navigateur : aucun octet n'est envoyé sur le réseau.

import { buildResult, decodeText, parseAllAsync, tryCloudTrail } from './parse';
import { looksLikeWindowsXml, parseEvtx, tryWindowsText } from './windows';
import { tryCsv } from './csv';
import { MAX_LINES, type FileKind, type Format, type LevelKey, type LogEntry, type ParseResult } from './types';

export interface SourceOption { value: string; count: number }

/** Avertissement affiché au-dessus de la liste (traduit par l'interface). */
export type Notice =
  | { code: 'truncated'; max: number }
  | { code: 'evtxTruncated'; max: number }
  | { code: 'evtxErrors'; count: number }
  | { code: 'evtxTruncatedErrors'; max: number; count: number }
  | { code: 'merged'; files: number };

export interface LoadedData {
  entries: LogEntry[];
  fmt: Partial<Record<Format, number>>;
  lvTotals: Partial<Record<LevelKey, number>>;
  sources: SourceOption[];
  tMin: number;
  tMax: number;
  fileName: string;
  fileSize: number;
  /** Type global reconnu (exports Windows…), sinon null : on décrit les formats détectés. */
  kind: FileKind | null;
  notice: Notice | null;
  /** Vue fusionnée de plusieurs fichiers (chaque entrée porte alors `file`). */
  merged?: boolean;
}

export type LoadErrorCode = 'unreadable' | 'notText' | 'empty' | 'encoding' | 'evtx' | 'zip';

/** Erreur de chargement porteuse d'un code, traduit par l'interface. */
export class LoadError extends Error {
  constructor(public code: LoadErrorCode, public file: string, public detail = '') {
    super(code + ': ' + file + (detail ? ' (' + detail + ')' : ''));
  }
}

/** Levée dans un worker quand le fichier doit être analysé côté page (XML Windows : il faut DOMParser). */
export class NeedsMainThread extends Error {}

export type ProgressCode = 'reading' | 'analysing' | 'decodingEvtx';
/** Étape de chargement (traduite par l'interface) ; `pct` de 0 à 1, null si inconnu. */
export interface ProgressStep { code: ProgressCode; file: string; size: number; pct: number | null }
export type Progress = (step: ProgressStep) => void;

/** Laisse le navigateur peindre l'indicateur de chargement avant un calcul lourd. */
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 40));

export function toLoadedData(res: ParseResult, name: string, size: number, kind: FileKind | null, notice: Notice | null): LoadedData {
  if (!res.entries.length) throw new LoadError('empty', name);
  const srcKeys = Object.keys(res.src).sort((a, b) => res.src[b] - res.src[a]);
  return {
    entries: res.entries, fmt: res.fmt, lvTotals: res.lv,
    sources: srcKeys.slice(0, 150).map((k) => ({ value: k, count: res.src[k] })),
    tMin: res.tMin, tMax: res.tMax, fileName: name, fileSize: size, kind, notice,
  };
}

export async function loadText(text: string, name: string, size: number, progress: Progress): Promise<LoadedData> {
  const nul = (text.slice(0, 4000).match(/\u0000/g) || []).length;
  if (nul > 8) throw new LoadError('notText', name);
  if (typeof DOMParser === 'undefined' && looksLikeWindowsXml(text.slice(0, 4000))) throw new NeedsMainThread();
  const step = (pct: number | null) => progress({ code: 'analysing', file: name, size, pct });
  step(0);
  await nextFrame();
  let win = null;
  try { win = tryWindowsText(text, MAX_LINES); } catch { win = null; }
  const trail = win ? null : tryCloudTrail(text, MAX_LINES);
  const csv = win || trail ? null : tryCsv(text, MAX_LINES);
  const doc = win ?? trail ?? csv;
  const res = doc ? buildResult(doc.records, doc.truncated) : await parseAllAsync(text, step);
  return toLoadedData(res, name, size, win?.kind ?? (trail ? 'cloudtrail' : csv ? 'csv' : null), res.truncated ? { code: 'truncated', max: MAX_LINES } : null);
}

async function loadBuffer(buf: ArrayBuffer, name: string, size: number, progress: Progress): Promise<LoadedData> {
  const head = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(7, buf.byteLength)));
  if (head === 'ElfFile') {
    const step = (pct: number | null) => progress({ code: 'decodingEvtx', file: name, size, pct });
    step(0);
    await nextFrame();
    let r;
    try { r = await parseEvtx(buf, MAX_LINES, step); } catch (e) { throw new LoadError('evtx', name, (e as Error).message); }
    let notice: Notice | null = null;
    if (r.truncated && r.errors) notice = { code: 'evtxTruncatedErrors', max: MAX_LINES, count: r.errors };
    else if (r.truncated) notice = { code: 'evtxTruncated', max: MAX_LINES };
    else if (r.errors) notice = { code: 'evtxErrors', count: r.errors };
    return toLoadedData(buildResult(r.records, r.truncated), name, size, 'evtx', notice);
  }
  let text: string;
  try { text = decodeText(buf); } catch { throw new LoadError('encoding', name); }
  return loadText(text, name, size, progress);
}

export async function loadFile(file: File, progress: Progress): Promise<LoadedData> {
  const step = (pct: number | null) => progress({ code: 'reading', file: file.name, size: file.size, pct });
  step(0);
  const gz = /\.gz$/i.test(file.name) && typeof DecompressionStream !== 'undefined';
  let buf: ArrayBuffer;
  try {
    if (typeof file.stream !== 'function' || typeof TransformStream === 'undefined') {
      // Navigateur sans flux : lecture d'un bloc (progression via FileReader)
      buf = await readWithFileReader(file, step);
      return loadBuffer(buf, file.name.replace(/\.gz$/i, ''), file.size, progress);
    }
    // Lecture en flux pour suivre les octets lus (avant décompression éventuelle)
    let read = 0;
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) { read += chunk.byteLength; step(file.size ? read / file.size : null); ctl.enqueue(chunk); },
    });
    let stream: ReadableStream<Uint8Array> = file.stream().pipeThrough(counter);
    if (gz) stream = stream.pipeThrough(new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
    buf = await new Response(stream).arrayBuffer();
  } catch {
    throw new LoadError('unreadable', file.name);
  }
  return loadBuffer(buf, file.name.replace(/\.gz$/i, ''), file.size, progress);
}

function readWithFileReader(file: File, step: (pct: number | null) => void): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onprogress = (e) => step(e.lengthComputable ? e.loaded / e.total : null);
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(file);
  });
}
