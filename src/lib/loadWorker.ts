// Worker de chargement : lecture, décompression, analyse et diagnostic hors du fil principal,
// pour que l'interface reste fluide sur les gros fichiers. Piloté par `loadClient.ts`.

import { LoadError, loadFile, loadText, NeedsMainThread, type LoadedData, type ProgressStep } from './load';
import { diagnoseAll, setCustomRules, type CustomRuleDef } from './diagnose';
import type { LogEntry } from './types';

/** `rules` : règles de diagnostic personnelles, à appliquer en plus des règles intégrées. */
export type WorkerRequest = ({ file: File } | { text: string; name: string; size: number }) & { rules?: CustomRuleDef[] };

/** Problème détecté, sous une forme transférable (la règle est désignée par son identifiant). */
export interface IssueLite { ruleId: string; count: number; first: number | null; last: number | null; ids: Int32Array; sampleId: number }

export type WorkerMessage =
  | { t: 'progress'; step: ProgressStep }
  | { t: 'meta'; data: Omit<LoadedData, 'entries'>; total: number }
  | { t: 'entries'; chunk: LogEntry[] }
  | { t: 'done' }
  | { t: 'issues'; issues: IssueLite[] }
  | { t: 'needMain' }
  | { t: 'error'; code: LoadError['code']; file: string; detail: string }
  | { t: 'fail'; message: string };

/** Taille des paquets d'entrées : assez petits pour ne pas figer la page à la réception. */
const CHUNK = 20000;

const ctx = self as unknown as {
  postMessage(m: WorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};

ctx.onmessage = async (ev) => {
  const req = ev.data;
  const progress = (step: ProgressStep) => ctx.postMessage({ t: 'progress', step });
  try {
    const data = 'file' in req ? await loadFile(req.file, progress) : await loadText(req.text, req.name, req.size, progress);
    const { entries, ...meta } = data;
    ctx.postMessage({ t: 'meta', data: meta, total: entries.length });
    for (let i = 0; i < entries.length; i += CHUNK) ctx.postMessage({ t: 'entries', chunk: entries.slice(i, i + CHUNK) });
    ctx.postMessage({ t: 'done' });

    setCustomRules(req.rules ?? []);
    const issues: IssueLite[] = diagnoseAll(entries).map((is) => ({
      ruleId: is.rule.id, count: is.count, first: is.first, last: is.last, ids: Int32Array.from(is.ids), sampleId: is.sample.id,
    }));
    ctx.postMessage({ t: 'issues', issues }, issues.map((i) => i.ids.buffer));
  } catch (e) {
    if (e instanceof NeedsMainThread) ctx.postMessage({ t: 'needMain' });
    else if (e instanceof LoadError) ctx.postMessage({ t: 'error', code: e.code, file: e.file, detail: e.detail });
    else ctx.postMessage({ t: 'fail', message: e instanceof Error ? e.message : String(e) });
  }
};
