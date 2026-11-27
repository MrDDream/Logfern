// Série temporelle d'un champ numérique (durée de réponse, taille, statut…) et comparaison
// de deux périodes ou de deux fichiers, message par message.

import { groupKey } from './parse';
import { fieldValue } from './query';
import type { LogEntry } from './types';

export type Agg = 'avg' | 'max' | 'p95' | 'sum' | 'count';

/** Valeur numérique d'un champ, ou null (les nombres écrits en texte sont acceptés). */
function num(e: LogEntry, key: string): number | null {
  const v = fieldValue(e, key);
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string' && v !== '' && /^-?\d+([.,]\d+)?$/.test(v.trim())) return Number(v.trim().replace(',', '.'));
  return null;
}

/** Champs qui ne se tracent pas : identifiants et numéros sans grandeur. */
const NOT_A_MEASURE = /(^|[._-])(id|pid|tid|port|line|thread|uid|gid|version|year)$|id$|^(EventID|EventRecordID|ProcessID|ThreadID|Level|Task|Opcode|level|lvl|severity|priority)$|^(@?ts|@?time|@?timestamp|date|datetime|epoch|start|end|started|ended|created|updated)(_?(at|ms|ns|us))?$/i;
/** Champs qui sont presque toujours la mesure recherchée : proposés en premier. */
const LIKELY_MEASURE = /duration|latency|elapsed|took|time[-_]?taken|response|ms$|seconds?$|bytes|size|length|count|rows|cpu|mem/i;

/** Champs numériques du fichier qui valent la peine d'être tracés (échantillon sur les gros fichiers). */
export function numericFields(entries: LogEntry[], keys: ReadonlySet<string>): string[] {
  const step = Math.max(1, Math.floor(entries.length / 3000));
  const stats = new Map<string, { n: number; values: Set<number> }>();
  for (const key of keys) {
    if (NOT_A_MEASURE.test(key)) continue;
    const st = { n: 0, values: new Set<number>() };
    for (let i = 0; i < entries.length; i += step) {
      const v = num(entries[i], key);
      if (v !== null) { st.n++; if (st.values.size < 8) st.values.add(v); }
    }
    if (st.n >= 5 && st.values.size >= 3) stats.set(key, st);
  }
  const rank = (k: string) => (LIKELY_MEASURE.test(k) ? 0 : 1);
  return [...stats.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1].n - a[1].n).map(([k]) => k);
}

export interface Point { t0: number; t1: number; value: number | null; count: number }

/** Agrège un champ numérique en `n` tranches de temps égales ; une tranche sans valeur vaut null. */
export function buildSeries(entries: LogEntry[], key: string, tMin: number, tMax: number, n: number, agg: Agg): Point[] {
  const w = (tMax - tMin) / n;
  const buckets: number[][] = Array.from({ length: n }, () => []);
  if (w > 0) {
    for (const e of entries) {
      if (e.time === null || e.time < tMin || e.time > tMax) continue;
      const v = num(e, key);
      if (v !== null) buckets[Math.min(n - 1, Math.floor((e.time - tMin) / w))].push(v);
    }
  }
  return buckets.map((vals, i) => {
    let value: number | null = null;
    if (vals.length) {
      if (agg === 'count') value = vals.length;
      else if (agg === 'sum') value = vals.reduce((s, v) => s + v, 0);
      else if (agg === 'max') value = Math.max(...vals);
      else if (agg === 'avg') value = vals.reduce((s, v) => s + v, 0) / vals.length;
      else { vals.sort((a, b) => a - b); value = vals[Math.min(vals.length - 1, Math.ceil(vals.length * 0.95) - 1)]; }
    }
    return { t0: tMin + i * w, t1: tMin + (i + 1) * w, value, count: vals.length };
  });
}

/** Plafond « rond » d'un axe : 1, 2 ou 5 fois une puissance de dix, juste au-dessus de la valeur. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

// ---------- Comparaison ----------

export interface Change {
  text: string;
  sample: LogEntry;
  /** Occurrences dans la référence (période précédente, ou premier fichier). */
  before: number;
  /** Occurrences dans la période ou le fichier comparé. */
  after: number;
}

export interface Comparison { up: Change[]; down: Change[]; totalBefore: number; totalAfter: number }

function compare(before: LogEntry[], after: LogEntry[], max: number): Comparison {
  const groups = new Map<string, { a: number; b: number; x: LogEntry }>();
  const add = (list: LogEntry[], side: 'a' | 'b') => {
    for (const e of list) {
      if (!e.gk) e.gk = groupKey(e);
      const g = groups.get(e.gk);
      if (g) g[side]++; else groups.set(e.gk, { a: side === 'a' ? 1 : 0, b: side === 'b' ? 1 : 0, x: e });
    }
  };
  add(before, 'a');
  add(after, 'b');
  const all = [...groups.values()].map((g) => ({ text: g.x.msg.slice(0, 200), sample: g.x, before: g.a, after: g.b }));
  return {
    // Les plus fortes hausses d'abord (un message nouveau compte comme une hausse), puis les plus fortes baisses
    up: all.filter((c) => c.after > c.before).sort((x, y) => (y.after - y.before) - (x.after - x.before)).slice(0, max),
    down: all.filter((c) => c.before > c.after).sort((x, y) => (y.before - y.after) - (x.before - x.after)).slice(0, max),
    totalBefore: before.length, totalAfter: after.length,
  };
}

/**
 * Compare une période à celle de même durée qui la précède immédiatement.
 * Renvoie null si la période précédente sort du fichier (rien à comparer).
 */
export function comparePeriods(entries: LogEntry[], period: [number, number], fileStart: number, max = 6): Comparison | null {
  const len = period[1] - period[0];
  const from = period[0] - len;
  if (!(len > 0) || from < fileStart - len * 0.5) return null;
  const before: LogEntry[] = [];
  const after: LogEntry[] = [];
  for (const e of entries) {
    if (e.time === null) continue;
    if (e.time >= from && e.time < period[0]) before.push(e);
    else if (e.time >= period[0] && e.time < period[1]) after.push(e);
  }
  return compare(before, after, max);
}

/** Compare deux fichiers de la vue fusionnée. */
export function compareFiles(entries: LogEntry[], fileA: string, fileB: string, max = 6): Comparison {
  return compare(entries.filter((e) => e.file === fileA), entries.filter((e) => e.file === fileB), max);
}
