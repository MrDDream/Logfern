// Réglages mémorisés partagés entre les onglets : filtres enregistrés, surlignages, historique de recherche,
// formats de ligne et règles de diagnostic personnels. Ils s'exportent dans un fichier, pour un autre poste.

import { useSyncExternalStore } from 'react';
import type { LevelKey } from './lib/types';
import type { WhenInput } from './lib/view';
import { compileFormat, type CustomFormat } from './lib/customFormat';
import { sanitizeRule, setCustomRules, type CustomRuleDef } from './lib/diagnose';
import { LEVELS } from './lib/types';

export interface SavedFilter {
  name: string;
  query: string;
  regex: boolean;
  source: string;
  levels: Record<LevelKey, boolean>;
  /** Jours et heures, ID d'événements Windows (absents des filtres enregistrés avant leur ajout). */
  when?: WhenInput;
  eventIds?: string[];
}
/** Surlignage : les lignes contenant `text` prennent la couleur n° `color` (1 à 5). */
export interface Highlight { text: string; color: number }
export interface Saved { filters: SavedFilter[]; highlights: Highlight[]; history: string[]; /** Formats de ligne personnalisés. */ formats: CustomFormat[]; /** Règles de diagnostic personnelles. */ rules: CustomRuleDef[] }

const KEY = 'logfern.saved';
const EMPTY: Saved = { filters: [], highlights: [], history: [], formats: [], rules: [] };
export const HIGHLIGHT_COLORS = [1, 2, 3, 4, 5];
const MAX_HISTORY = 12;

function cleanList<T>(list: unknown, clean: (x: unknown) => T | null): T[] {
  return Array.isArray(list) ? list.map(clean).filter((x): x is T => x !== null) : [];
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

function cleanFilter(x: unknown): SavedFilter | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const name = text(o.name, 40).trim();
  if (!name) return null;
  const lv = (o.levels && typeof o.levels === 'object' ? o.levels : {}) as Record<string, unknown>;
  const levels = Object.fromEntries(LEVELS.map((l) => [l, lv[l] !== false])) as Record<LevelKey, boolean>;
  const w = o.when && typeof o.when === 'object' ? o.when as Record<string, unknown> : null;
  return {
    name, query: text(o.query, 2000), regex: o.regex === true, source: text(o.source, 200), levels,
    ...(w ? { when: { dayFrom: text(w.dayFrom, 10), dayTo: text(w.dayTo, 10), timeFrom: text(w.timeFrom, 8), timeTo: text(w.timeTo, 8) } } : {}),
    ...(Array.isArray(o.eventIds) ? { eventIds: o.eventIds.filter((i): i is string => typeof i === 'string' && /^\d{1,6}$/.test(i)).slice(0, 200) } : {}),
  };
}

function cleanHighlight(x: unknown): Highlight | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const t = text(o.text, 80).trim();
  return t && typeof o.color === 'number' && HIGHLIGHT_COLORS.includes(o.color) ? { text: t, color: o.color } : null;
}

function cleanFormat(x: unknown): CustomFormat | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const name = text(o.name, 40).trim();
  const pattern = text(o.pattern, 2000);
  return name && 're' in compileFormat(pattern) ? { name, pattern } : null;
}

function read(): Saved {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { filters: Array.isArray(p.filters) ? p.filters : [], highlights: Array.isArray(p.highlights) ? p.highlights : [], history: Array.isArray(p.history) ? p.history : [], formats: Array.isArray(p.formats) ? p.formats : [], rules: cleanList(p.rules, sanitizeRule) };
  } catch { return EMPTY; }
}

let state: Saved = read();
setCustomRules(state.rules);
const listeners = new Set<() => void>();

function update(next: Saved) {
  if (next.rules !== state.rules) setCustomRules(next.rules);
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* stockage indisponible */ }
  listeners.forEach((l) => l());
}

export function useSaved(): Saved {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export const savedActions = {
  saveFilter(f: SavedFilter) { update({ ...state, filters: [...state.filters.filter((x) => x.name !== f.name), f] }); },
  removeFilter(name: string) { update({ ...state, filters: state.filters.filter((x) => x.name !== name) }); },
  addHighlight(h: Highlight) { update({ ...state, highlights: [...state.highlights.filter((x) => x.text.toLowerCase() !== h.text.toLowerCase()), h] }); },
  removeHighlight(text: string) { update({ ...state, highlights: state.highlights.filter((x) => x.text !== text) }); },
  /** Ajoute une recherche en tête de l'historique (sans doublon). */
  remember(query: string) {
    const q = query.trim();
    if (!q || state.history[0] === q) return;
    update({ ...state, history: [q, ...state.history.filter((x) => x !== q)].slice(0, MAX_HISTORY) });
  },
  clearHistory() { update({ ...state, history: [] }); },
  saveFormat(f: CustomFormat) { update({ ...state, formats: [...state.formats.filter((x) => x.name !== f.name), f] }); },
  removeFormat(name: string) { update({ ...state, formats: state.formats.filter((x) => x.name !== name) }); },
  saveRule(r: CustomRuleDef) { update({ ...state, rules: [...state.rules.filter((x) => x.id !== r.id), r] }); },
  removeRule(id: string) { update({ ...state, rules: state.rules.filter((x) => x.id !== id) }); },
  /** État courant, hors de React (chargement d'un fichier). */
  get(): Saved { return state; },
  /** Relit le stockage (tests). */
  reload() { state = read(); setCustomRules(state.rules); listeners.forEach((l) => l()); },
};

// ---------- Export et import des réglages ----------

export interface ImportResult {
  filters: number; highlights: number; formats: number; rules: number;
  /** Réglages d'affichage du fichier, à valider et appliquer par l'appelant ; null s'il n'y en a pas. */
  display: unknown;
}

/**
 * Fichier de réglages : filtres, surlignages, formats et règles, avec les réglages d'affichage fournis.
 * L'historique de recherche et les fichiers récents n'y figurent pas.
 */
export function exportSettings(display: object): string {
  return JSON.stringify({
    app: 'logfern', kind: 'settings', version: 1, exportedAt: new Date().toISOString(),
    display, filters: state.filters, highlights: state.highlights, formats: state.formats, rules: state.rules,
  }, null, 2) + '\n';
}

/**
 * Importe un fichier de réglages : chaque élément valide est ajouté, ou remplace celui de même nom.
 * Renvoie le nombre d'éléments repris, ou null si le fichier n'est pas un fichier de réglages logfern.
 */
export function importSettings(json: string): ImportResult | null {
  let p: Record<string, unknown>;
  try { p = JSON.parse(json); } catch { return null; }
  if (!p || typeof p !== 'object' || p.app !== 'logfern' || p.kind !== 'settings') return null;
  const filters = cleanList(p.filters, cleanFilter);
  const highlights = cleanList(p.highlights, cleanHighlight);
  const formats = cleanList(p.formats, cleanFormat);
  const rules = cleanList(p.rules, sanitizeRule);
  const merge = <T,>(old: T[], add: T[], key: (x: T) => string) => [...old.filter((o) => !add.some((a) => key(a) === key(o))), ...add];
  update({
    ...state,
    filters: merge(state.filters, filters, (x) => x.name),
    highlights: merge(state.highlights, highlights, (x) => x.text.toLowerCase()),
    formats: merge(state.formats, formats, (x) => x.name),
    rules: merge(state.rules, rules, (x) => x.id),
  });
  return { filters: filters.length, highlights: highlights.length, formats: formats.length, rules: rules.length, display: p.display && typeof p.display === 'object' ? p.display : null };
}
