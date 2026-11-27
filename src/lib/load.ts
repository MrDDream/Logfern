// Chargement d'un fichier ou d'un texte collé → données prêtes à afficher.
// Tout se passe dans le navigateur : aucun octet n'est envoyé sur le réseau.

import { buildResult, decodeText, parseAll } from './parse';
import { parseEvtx, tryWindowsText } from './windows';
import { fmtNum, fmtSize } from './format';
import { MAX_LINES, type Format, type LevelKey, type LogEntry, type ParseResult } from './types';

export interface SourceOption { value: string; label: string }

export interface LoadedData {
  entries: LogEntry[];
  fmt: Partial<Record<Format, number>>;
  lvTotals: Partial<Record<LevelKey, number>>;
  sources: SourceOption[];
  tMin: number;
  tMax: number;
  fileName: string;
  fileSize: number;
  /** Type de fichier reconnu globalement (Windows…), sinon null : on décrit les formats détectés. */
  kind: string | null;
  notice: string | null;
}

type Progress = (text: string) => void;

/** Laisse le navigateur peindre l'indicateur de chargement avant un calcul lourd. */
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 40));

function finish(res: ParseResult, name: string, size: number, kind: string | null, notice: string): LoadedData {
  if (!res.entries.length) throw new Error('Aucune entrée à lire dans « ' + name + ' ».');
  const srcKeys = Object.keys(res.src).sort((a, b) => res.src[b] - res.src[a]);
  return {
    entries: res.entries, fmt: res.fmt, lvTotals: res.lv,
    sources: srcKeys.slice(0, 150).map((k) => ({ value: k, label: k + ' (' + fmtNum(res.src[k]) + ')' })),
    tMin: res.tMin, tMax: res.tMax, fileName: name, fileSize: size, kind, notice: notice || null,
  };
}

export async function loadText(text: string, name: string, size: number, progress: Progress): Promise<LoadedData> {
  const nul = (text.slice(0, 4000).match(/\u0000/g) || []).length;
  if (nul > 8) throw new Error('« ' + name + ' » ne ressemble pas à un fichier texte.');
  progress('Analyse de ' + fmtSize(size) + '…');
  await nextFrame();
  let win = null;
  try { win = tryWindowsText(text, MAX_LINES); } catch { win = null; }
  const res = win ? buildResult(win.records, win.truncated) : parseAll(text);
  const notice = res.truncated ? 'Fichier très long : seules les ' + fmtNum(MAX_LINES) + ' premières entrées ont été chargées.' : '';
  return finish(res, name, size, win ? win.kind ?? null : null, notice);
}

async function loadBuffer(buf: ArrayBuffer, name: string, size: number, progress: Progress): Promise<LoadedData> {
  const head = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(7, buf.byteLength)));
  if (head === 'ElfFile') {
    progress('Décodage du journal Windows (' + fmtSize(size) + ')…');
    await nextFrame();
    let r;
    try { r = parseEvtx(buf, MAX_LINES); } catch (e) {
      throw new Error('Ce journal Windows n’a pas pu être lu : ' + (e as Error).message);
    }
    const notes: string[] = [];
    if (r.truncated) notes.push('Journal très long : seuls les ' + fmtNum(MAX_LINES) + ' premiers événements ont été chargés.');
    if (r.errors) notes.push(fmtNum(r.errors) + ' événement' + (r.errors > 1 ? 's' : '') + ' n’ont pas pu être décodés (zone du fichier endommagée).');
    return finish(buildResult(r.records, r.truncated), name, size, 'Journal Windows (.evtx)', notes.join(' '));
  }
  let text: string;
  try { text = decodeText(buf); } catch { throw new Error('Encodage du fichier non reconnu.'); }
  return loadText(text, name, size, progress);
}

export async function loadFile(file: File, progress: Progress): Promise<LoadedData> {
  progress('Lecture de « ' + file.name + ' »…');
  const gz = /\.gz$/i.test(file.name) && typeof DecompressionStream !== 'undefined';
  let buf: ArrayBuffer;
  try {
    buf = gz
      ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : await file.arrayBuffer();
  } catch {
    throw new Error('Impossible de lire « ' + file.name + ' ».');
  }
  return loadBuffer(buf, file.name.replace(/\.gz$/i, ''), file.size, progress);
}
