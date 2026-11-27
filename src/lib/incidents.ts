// Détection des rafales d'erreurs (« incidents ») et des messages nouveaux ou rares.
// Tout est calculé en une passe sur les entrées, sans réseau.

import { groupKey } from './parse';
import type { LogEntry } from './types';

export interface Incident {
  start: number;
  end: number;
  /** Nombre d'erreurs (niveaux erreur et fatal) pendant la rafale. */
  count: number;
  messages: { text: string; count: number; sample: LogEntry }[];
  sources: { name: string; count: number }[];
}

const isBad = (e: LogEntry) => e.lv === 'error' || e.lv === 'fatal';

function top<T>(map: Map<string, { n: number; x: T }>, n: number): { key: string; n: number; x: T }[] {
  return [...map.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, n).map(([key, v]) => ({ key, n: v.n, x: v.x }));
}

/**
 * Repère les périodes où les erreurs dépassent nettement leur rythme habituel :
 * tranches de temps dont le nombre d'erreurs excède la moyenne de plus de trois écarts-types.
 */
export function findIncidents(entries: LogEntry[], tMin: number, tMax: number, max = 5): Incident[] {
  const span = tMax - tMin;
  if (!(span > 0)) return [];
  const bad = entries.filter((e) => isBad(e) && e.time !== null);
  if (bad.length < 8) return [];
  const w = Math.max(1000, span / 240);
  const n = Math.floor(span / w) + 1;
  const counts = Array.from({ length: n }, () => 0);
  const idx = (e: LogEntry) => Math.min(n - 1, Math.max(0, Math.floor((e.time! - tMin) / w)));
  for (const e of bad) counts[idx(e)]++;
  const mean = bad.length / n;
  const sd = Math.sqrt(counts.reduce((s, c) => s + (c - mean) ** 2, 0) / n);
  const threshold = Math.max(5, mean + 3 * sd);

  // Suites de tranches « chaudes », en tolérant une tranche calme entre deux
  const runs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (counts[i] < threshold) continue;
    const last = runs[runs.length - 1];
    if (last && i - last[1] <= 2) last[1] = i;
    else runs.push([i, i]);
  }

  // Le début et la fin d'une rafale passent souvent sous le seuil : on étend aux tranches voisines
  // qui restent au-dessus du rythme habituel
  for (const run of runs) {
    while (run[0] > 0 && counts[run[0] - 1] > mean && counts[run[0] - 1] >= 1) run[0]--;
    while (run[1] < n - 1 && counts[run[1] + 1] > mean && counts[run[1] + 1] >= 1) run[1]++;
  }

  const out: Incident[] = runs.map(([a, b]) => {
    const inRun = bad.filter((e) => { const i = idx(e); return i >= a && i <= b; });
    const msgs = new Map<string, { n: number; x: LogEntry }>();
    const srcs = new Map<string, { n: number; x: null }>();
    let start = Infinity;
    let end = -Infinity;
    for (const e of inRun) {
      if (e.time! < start) start = e.time!;
      if (e.time! > end) end = e.time!;
      if (!e.gk) e.gk = groupKey(e);
      const m = msgs.get(e.gk);
      if (m) m.n++; else msgs.set(e.gk, { n: 1, x: e });
      if (e.source) { const s = srcs.get(e.source); if (s) s.n++; else srcs.set(e.source, { n: 1, x: null }); }
    }
    return {
      start, end, count: inRun.length,
      messages: top(msgs, 3).map((m) => ({ text: m.x.msg.slice(0, 200), count: m.n, sample: m.x })),
      sources: top(srcs, 3).map((s) => ({ name: s.key, count: s.n })),
    };
  });
  return out.sort((x, y) => y.count - x.count).slice(0, max).sort((x, y) => x.start - y.start);
}

export interface Novel { text: string; count: number; first: number | null; sample: LogEntry }

/**
 * Messages apparus pour la première fois pendant la période [from, to) : aucun message du même
 * groupe n'existe avant. Utile pour voir ce qui a changé au début d'une panne.
 */
export function newInPeriod(entries: LogEntry[], from: number, to: number, max = 8): Novel[] {
  const seen = new Set<string>();
  const fresh = new Map<string, { n: number; x: LogEntry }>();
  let anyBefore = false;
  for (const e of entries) {
    if (e.time === null) continue;
    if (!e.gk) e.gk = groupKey(e);
    if (e.time < from) { seen.add(e.gk); anyBefore = true; continue; }
    if (e.time >= to || seen.has(e.gk)) continue;
    const f = fresh.get(e.gk);
    if (f) f.n++; else fresh.set(e.gk, { n: 1, x: e });
  }
  // Sans rien avant la période, tout serait « nouveau » : la liste n'aurait pas de sens
  if (!anyBefore) return [];
  const rank = (e: LogEntry) => (isBad(e) ? 0 : e.lv === 'warn' ? 1 : 2);
  return [...fresh.values()].sort((a, b) => rank(a.x) - rank(b.x) || b.n - a.n).slice(0, max)
    .map((f) => ({ text: f.x.msg.slice(0, 200), count: f.n, first: f.x.time, sample: f.x }));
}

/** Alertes et erreurs vues une ou deux fois seulement : souvent le signal noyé dans le bruit. */
export function rareMessages(entries: LogEntry[], max = 8): Novel[] {
  const groups = new Map<string, { n: number; x: LogEntry }>();
  for (const e of entries) {
    if (!isBad(e) && e.lv !== 'warn') continue;
    if (!e.gk) e.gk = groupKey(e);
    const g = groups.get(e.gk);
    if (g) g.n++; else groups.set(e.gk, { n: 1, x: e });
  }
  // Un fichier où tout est rare n'apprend rien : il faut des messages fréquents pour comparer
  if (![...groups.values()].some((g) => g.n > 2)) return [];
  return [...groups.values()].filter((g) => g.n <= 2).sort((a, b) => (isBad(b.x) ? 1 : 0) - (isBad(a.x) ? 1 : 0) || a.n - b.n).slice(0, max)
    .map((g) => ({ text: g.x.msg.slice(0, 200), count: g.n, first: g.x.time, sample: g.x }));
}

/** Vrai si une valeur de champ ressemble à un identifiant qu'on peut suivre de ligne en ligne. */
export function isIdLike(key: string, value: string): boolean {
  const v = value.trim();
  if (v.length < 4 || v.length > 80 || /\s/.test(v)) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) || /^\{[0-9a-f-]{36}\}$/i.test(v)) return true;
  if (/^(0x)?[0-9a-f]{8,}$/i.test(v) && /[a-f]/i.test(v)) return true;
  // Sinon, le nom du champ doit désigner un identifiant (request_id, traceId, LogonId, ActivityID…)
  return /(^|[._-])(id|guid|uuid)$|id$|session|trace|span|correlation|request|transaction|logonid|activityid/i.test(key) && !/^(pid|tid|uid|gid|eventid|eventrecordid|processid|threadid)$/i.test(key) && /\d/.test(v);
}
