// Réglages mémorisés partagés entre les onglets : filtres enregistrés, surlignages et historique de recherche.

import { useSyncExternalStore } from 'react';
import type { LevelKey } from './lib/types';
import type { WhenInput } from './lib/view';
import type { CustomFormat } from './lib/customFormat';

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
export interface Saved { filters: SavedFilter[]; highlights: Highlight[]; history: string[]; /** Formats de ligne personnalisés. */ formats: CustomFormat[] }

const KEY = 'logfern.saved';
const EMPTY: Saved = { filters: [], highlights: [], history: [], formats: [] };
export const HIGHLIGHT_COLORS = [1, 2, 3, 4, 5];
const MAX_HISTORY = 12;

function read(): Saved {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { filters: Array.isArray(p.filters) ? p.filters : [], highlights: Array.isArray(p.highlights) ? p.highlights : [], history: Array.isArray(p.history) ? p.history : [], formats: Array.isArray(p.formats) ? p.formats : [] };
  } catch { return EMPTY; }
}

let state: Saved = read();
const listeners = new Set<() => void>();

function update(next: Saved) {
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
  /** État courant, hors de React (chargement d'un fichier). */
  get(): Saved { return state; },
  /** Relit le stockage (tests). */
  reload() { state = read(); listeners.forEach((l) => l()); },
};
