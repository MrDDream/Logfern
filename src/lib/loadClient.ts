// Côté page : charge un fichier ou un texte dans un worker (voir `loadWorker.ts`) et
// reconstitue les données. Sans worker disponible, tout se fait sur le fil principal.

import { LoadError, loadFile, loadText, type LoadedData, type Progress } from './load';
import { diagnoseAll, getCustomRules, ruleById, type Issue } from './diagnose';
import type { IssueLite, WorkerMessage, WorkerRequest } from './loadWorker';
import type { LogEntry } from './types';

export interface LoadResult {
  data: LoadedData;
  /** Diagnostic de tout le fichier, disponible un peu après les données. */
  issues: Promise<Issue[]>;
}

/** Part de la barre de progression consacrée à l'analyse ; le reste couvre la réception des entrées. */
const PARSE_SHARE = 0.85;

function onMainThread(job: (p: Progress) => Promise<LoadedData>, progress: Progress): Promise<LoadResult> {
  return job(progress).then((data) => ({
    data,
    // Différé pour laisser l'affichage se faire d'abord
    issues: new Promise<Issue[]>((resolve) => setTimeout(() => resolve(diagnoseAll(data.entries)), 60)),
  }));
}

function toIssues(lite: IssueLite[], entries: LogEntry[]): Issue[] {
  const out: Issue[] = [];
  for (const l of lite) {
    const rule = ruleById(l.ruleId);
    if (rule) out.push({ rule, count: l.count, first: l.first, last: l.last, ids: new Set(l.ids), sample: entries[l.sampleId] });
  }
  return out;
}

function inWorker(req: WorkerRequest, fallback: (p: Progress) => Promise<LoadedData>, progress: Progress): Promise<LoadResult> {
  if (typeof Worker === 'undefined') return onMainThread(fallback, progress);
  let worker: Worker;
  try {
    worker = new Worker(new URL('./loadWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return onMainThread(fallback, progress);
  }

  return new Promise<LoadResult>((resolve, reject) => {
    const entries: LogEntry[] = [];
    let meta: Omit<LoadedData, 'entries'> | null = null;
    let total = 0;
    let settled = false;
    let resolveIssues: (i: Issue[]) => void = () => {};
    const issues = new Promise<Issue[]>((r) => { resolveIssues = r; });
    const toMain = () => { settled = true; worker.terminate(); onMainThread(fallback, progress).then(resolve, reject); };

    worker.onmessage = (ev: MessageEvent<WorkerMessage>) => {
      const m = ev.data;
      switch (m.t) {
        case 'progress':
          // L'analyse n'occupe qu'une partie de la barre : la réception des entrées prend le reste
          progress(m.step.code === 'reading' || m.step.pct === null ? m.step : { ...m.step, pct: m.step.pct * PARSE_SHARE });
          break;
        case 'meta':
          meta = m.data; total = m.total;
          break;
        case 'entries':
          for (const e of m.chunk) entries.push(e);
          if (meta) progress({ code: 'analysing', file: meta.fileName, size: meta.fileSize, pct: PARSE_SHARE + (1 - PARSE_SHARE) * (entries.length / Math.max(1, total)) });
          break;
        case 'done':
          settled = true;
          resolve({ data: { ...meta!, entries }, issues });
          break;
        case 'issues':
          resolveIssues(toIssues(m.issues, entries));
          worker.terminate();
          break;
        case 'needMain':
          toMain();
          break;
        case 'error':
          settled = true; worker.terminate();
          reject(new LoadError(m.code, m.file, m.detail));
          break;
        case 'fail':
          settled = true; worker.terminate();
          reject(new Error(m.message));
          break;
      }
    };
    // Worker impossible à démarrer ou planté : on reprend côté page (ou on rend un diagnostic vide)
    worker.onerror = (e) => {
      e.preventDefault?.();
      if (settled) { resolveIssues([]); worker.terminate(); } else toMain();
    };
    worker.postMessage({ ...req, rules: getCustomRules() });
  });
}

export function openFile(file: File, progress: Progress): Promise<LoadResult> {
  return inWorker({ file }, (p) => loadFile(file, p), progress);
}

export function openText(text: string, name: string, size: number, progress: Progress): Promise<LoadResult> {
  return inWorker({ text, name, size }, (p) => loadText(text, name, size, p), progress);
}
