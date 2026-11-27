// Vue filtrée : recherche, niveaux, source, période, regroupement et histogramme.

import { groupKey } from './parse';
import { dayAndSecond, type Lang } from './format';
import { displayMsg } from './display';
import { matchQuery, parseQuery } from './query';
import { LEVELS, type LevelKey, type LogEntry } from './types';

export const HIST_N = 80;
/** Temps maximal accordé au filtrage par expression régulière. */
const REGEX_BUDGET_MS = 1500;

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
  /** Langue d'affichage : la recherche porte aussi sur le message traduit. */
  lang: Lang;
  /** Champs présents dans le fichier, pour la syntaxe `champ:valeur`. */
  keys: ReadonlySet<string>;
  /** Entrées épinglées à afficher seules (null = pas de filtre). */
  pins: ReadonlySet<number> | null;
  /** Identifiant suivi : seules les entrées qui le contiennent sont gardées (null = pas de suivi). */
  follow: string | null;
  /** Jours et heures du jour à garder (null = pas de filtre). */
  when: WhenFilter | null;
  /** ID d'événements Windows à garder (null = pas de filtre). */
  eventIds: ReadonlySet<string> | null;
}

/**
 * Filtre de date et d'heure, dans le fuseau d'affichage. Chaque borne est facultative :
 * - `dayFrom` / `dayTo` : jours AAAAMMJJ, bornes incluses (un seul jour = deux bornes égales) ;
 * - `timeFrom` / `timeTo` : secondes dans la journée, appliquées à chaque jour. `timeFrom` seul = « après »,
 *   `timeTo` seul = « avant » ; si `timeFrom` dépasse `timeTo`, la plage enjambe minuit (22:00 → 06:00).
 */
export interface WhenFilter { dayFrom: number | null; dayTo: number | null; timeFrom: number | null; timeTo: number | null }

/** Filtre de date et d'heure tel que saisi : dates AAAA-MM-JJ, heures en texte libre sur 24 h. */
export interface WhenInput { dayFrom: string; dayTo: string; timeFrom: string; timeTo: string }
export const NO_WHEN: WhenInput = { dayFrom: '', dayTo: '', timeFrom: '', timeTo: '' };

/** Vrai si l'instant satisfait le filtre de date et d'heure. */
export function matchWhen(w: WhenFilter, ms: number): boolean {
  const [day, sec] = dayAndSecond(ms);
  if (w.dayFrom !== null && day < w.dayFrom) return false;
  if (w.dayTo !== null && day > w.dayTo) return false;
  const { timeFrom: a, timeTo: b } = w;
  if (a !== null && b !== null) return a <= b ? sec >= a && sec < b : sec >= a || sec < b;
  if (a !== null) return sec >= a;
  if (b !== null) return sec < b;
  return true;
}

export interface GroupInfo { e: LogEntry; count: number; first: number | null; last: number | null }
export interface Bucket { e: number; w: number; o: number }
export interface Histogram { B: Bucket[]; w: number; max: number }

export interface View {
  /** Motif à surligner dans les messages. */
  re: RegExp | null;
  err: string | null;
  /** Vrai si le filtrage par regex a été interrompu car trop lent (résultats partiels). */
  slow: boolean;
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
  // Mode regex : tout le texte saisi est une expression ; sinon, recherche avancée (query.ts)
  if (f.query && f.regex) {
    try { re = new RegExp(f.query, 'i'); }
    catch (e) { err = (e as Error).message; re = null; }
  }
  const q = f.query && !f.regex ? parseQuery(f.query, f.keys) : null;
  const counts = {} as Record<LevelKey, number>;
  LEVELS.forEach((l) => { counts[l] = 0; });
  const filtered: LogEntry[] = [];
  const timed: LogEntry[] = [];
  const srcQ = f.source.trim().toLowerCase();
  let slow = false;
  const guard = !!re && f.regex;
  const t0 = guard ? performance.now() : 0;
  let seen = 0;
  for (const e of entries) {
    // Regex trop coûteuse : on s'arrête plutôt que de figer la page
    if (guard && (++seen & 2047) === 0 && performance.now() - t0 > REGEX_BUDGET_MS) { slow = true; break; }
    if (srcQ && (!e.source || e.source.toLowerCase().indexOf(srcQ) < 0)) continue;
    if (f.issue && !f.issue.has(e.id)) continue;
    if (f.pins && !f.pins.has(e.id)) continue;
    if (f.follow && !e.raw.includes(f.follow)) continue;
    if (f.eventIds && !(e.win && f.eventIds.has(e.win.id))) continue;
    // Une entrée sans horodatage ne peut pas satisfaire un filtre de date ou d'heure
    if (f.when && (e.time === null || !matchWhen(f.when, e.time))) continue;
    if (re && !re.test(e.raw) && !re.test(e.msg) && !(e.win && !e.full && re.test(displayMsg(e, f.lang)))) continue;
    if (q && !matchQuery(q, e, f.lang)) continue;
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
  if (tMax > tMin && entries.length > 1) {
    const w = (tMax - tMin) / HIST_N;
    const B: Bucket[] = Array.from({ length: HIST_N }, () => ({ e: 0, w: 0, o: 0 }));
    for (const te of timed) {
      // Hors des bornes affichées (histogramme zoomé)
      if (te.time! < tMin || te.time! > tMax) continue;
      const b = B[Math.min(HIST_N - 1, Math.max(0, Math.floor((te.time! - tMin) / w)))];
      if (te.lv === 'error' || te.lv === 'fatal') b.e++;
      else if (te.lv === 'warn') b.w++;
      else b.o++;
    }
    let max = 1;
    B.forEach((x) => { const tot = x.e + x.w + x.o; if (tot > max) max = tot; });
    hist = { B, w, max };
  }
  return { re: re ?? q?.highlight ?? null, err, slow, counts, filtered, rows, groupInfo, hist };
}
