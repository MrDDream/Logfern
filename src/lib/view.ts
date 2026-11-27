// Vue filtrée : recherche, niveaux, source, période, regroupement et histogramme.

import { groupKey } from './parse';
import { escapeRe } from './format';
import { LEVELS, type LevelKey, type LogEntry } from './types';

export const HIST_N = 80;

export interface Filters {
  query: string;
  regex: boolean;
  levels: Record<LevelKey, boolean>;
  source: string;
  range: [number, number] | null;
  group: boolean;
  newest: boolean;
  /** Entrées d'un problème détecté par le diagnostic (null = pas de filtre). */
  issue: Set<number> | null;
}

export interface GroupInfo { e: LogEntry; count: number; first: number | null; last: number | null }
export interface Bucket { e: number; w: number; o: number }
export interface Histogram { B: Bucket[]; w: number; max: number }

export interface View {
  re: RegExp | null;
  err: string | null;
  /** Nombre d'entrées par niveau, une fois les autres filtres appliqués (pour les puces). */
  counts: Record<LevelKey, number>;
  filtered: LogEntry[];
  /** Lignes à afficher : filtrées, éventuellement regroupées et inversées. */
  rows: LogEntry[];
  groupInfo: Map<number, GroupInfo> | null;
  hist: Histogram | null;
}

export const ALL_LEVELS = (): Record<LevelKey, boolean> =>
  ({ fatal: true, error: true, warn: true, info: true, debug: true, trace: true, none: true });

export function computeView(entries: LogEntry[], tMin: number, tMax: number, f: Filters): View {
  let re: RegExp | null = null;
  let err: string | null = null;
  if (f.query) {
    try { re = new RegExp(f.regex ? f.query : escapeRe(f.query), 'i'); }
    catch (e) { err = (e as Error).message; re = null; }
  }
  const counts = {} as Record<LevelKey, number>;
  LEVELS.forEach((l) => { counts[l] = 0; });
  const filtered: LogEntry[] = [];
  const timed: LogEntry[] = [];
  const srcQ = f.source.trim().toLowerCase();
  for (const e of entries) {
    if (srcQ && (!e.source || e.source.toLowerCase().indexOf(srcQ) < 0)) continue;
    if (f.issue && !f.issue.has(e.id)) continue;
    if (re && !re.test(e.raw) && !re.test(e.msg)) continue;
    const inRange = !f.range || (e.time !== null && e.time >= f.range[0] && e.time < f.range[1]);
    if (inRange) counts[e.lv]++;
    if (!f.levels[e.lv]) continue;
    // L'histogramme ignore la période choisie, pour qu'on puisse la modifier.
    if (e.time !== null) timed.push(e);
    if (inRange) filtered.push(e);
  }

  let rows = filtered;
  let groupInfo: Map<number, GroupInfo> | null = null;
  if (f.group) {
    const map = new Map<string, GroupInfo>();
    const order: GroupInfo[] = [];
    for (const e of filtered) {
      if (!e.gk) e.gk = groupKey(e);
      let g = map.get(e.gk);
      if (!g) { g = { e, count: 0, first: null, last: null }; map.set(e.gk, g); order.push(g); }
      g.count++;
      if (e.time !== null) {
        if (g.first === null || e.time < g.first) g.first = e.time;
        if (g.last === null || e.time > g.last) g.last = e.time;
      }
    }
    groupInfo = new Map();
    rows = order.map((x) => { groupInfo!.set(x.e.id, x); return x.e; });
  }
  if (f.newest) rows = rows.slice().reverse();

  let hist: Histogram | null = null;
  if (tMax > tMin && timed.length > 1) {
    const w = (tMax - tMin) / HIST_N;
    const B: Bucket[] = Array.from({ length: HIST_N }, () => ({ e: 0, w: 0, o: 0 }));
    for (const te of timed) {
      const b = B[Math.min(HIST_N - 1, Math.max(0, Math.floor((te.time! - tMin) / w)))];
      if (te.lv === 'error' || te.lv === 'fatal') b.e++;
      else if (te.lv === 'warn') b.w++;
      else b.o++;
    }
    let max = 1;
    B.forEach((x) => { const tot = x.e + x.w + x.o; if (tot > max) max = tot; });
    hist = { B, w, max };
  }
  return { re, err, counts, filtered, rows, groupInfo, hist };
}
