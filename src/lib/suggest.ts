// Suggestions de la zone de recherche : noms de champs, valeurs d'un champ, niveaux et sources.

import { fieldValue, quote } from './query';
import { LEVELS, type LogEntry } from './types';

export interface Suggestion {
  /** Texte affiché. */
  label: string;
  /** Précision affichée à droite (nombre d'entrées…). */
  hint?: string;
  /** Recherche complète après acceptation, et position du curseur. */
  value: string;
  caret: number;
}

const BUILTIN = ['level', 'source', 'msg', 'line', 'id'];
const MAX = 8;

/** Jeton en cours de saisie : ce qui précède le curseur depuis le dernier espace (hors guillemets ouverts). */
function currentToken(text: string, caret: number): { start: number; token: string } | null {
  const before = text.slice(0, caret);
  // Guillemet non refermé : on est dans une phrase, pas de suggestion
  if ((before.match(/"/g) || []).length % 2 === 1) return null;
  const m = before.match(/(\S*)$/);
  return m ? { start: caret - m[1].length, token: m[1] } : null;
}

/** Valeurs les plus fréquentes d'un champ (échantillon sur les gros fichiers). */
function topValues(entries: LogEntry[], key: string, prefix: string): { v: string; n: number }[] {
  const counts = new Map<string, number>();
  const step = Math.max(1, Math.floor(entries.length / 20000));
  const p = prefix.toLowerCase();
  for (let i = 0; i < entries.length; i += step) {
    const raw = key === 'source' ? entries[i].source : key === 'file' ? entries[i].file : fieldValue(entries[i], key);
    if (raw === undefined || raw === null || raw === '' || typeof raw === 'object') continue;
    const v = String(raw);
    if (v.length > 120 || (p && !v.toLowerCase().includes(p))) continue;
    counts.set(v, (counts.get(v) || 0) + step);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX).map(([v, n]) => ({ v, n }));
}

/**
 * @param keys champs présents dans le fichier
 * @param fmt mise en forme d'un nombre d'entrées
 */
export function suggest(text: string, caret: number, keys: ReadonlySet<string>, entries: LogEntry[], merged: boolean, fmt: (n: number) => string): Suggestion[] {
  const cur = currentToken(text, caret);
  if (!cur || cur.token === '' || cur.token === '-') return [];
  const neg = cur.token.startsWith('-') ? '-' : '';
  const body = cur.token.slice(neg.length);
  const head = text.slice(0, cur.start) + neg;
  const tail = text.slice(caret);
  const done = (label: string, insert: string, hint?: string): Suggestion => {
    // Un espace après une valeur complète, rien après « champ: » pour enchaîner sur la valeur
    const sep = insert.endsWith(':') || tail.startsWith(' ') ? '' : ' ';
    return { label, hint, value: head + insert + sep + tail, caret: (head + insert + sep).length };
  };

  const colon = body.indexOf(':');
  if (colon > 0) {
    const key = body.slice(0, colon);
    const known = BUILTIN.includes(key.toLowerCase()) || key === 'file' || keys.has(key);
    if (!known) return [];
    const typed = body.slice(colon + 1).replace(/^(>=|<=|>|<|=)/, '').replace(/^"/, '');
    if (/^(level|lvl)$/i.test(key)) {
      return LEVELS.filter((l) => l.startsWith(typed.toLowerCase())).slice(0, MAX).map((l) => done(key + ':' + l, key + ':' + l));
    }
    if (/^(msg|message|line)$/i.test(key)) return [];
    const k = /^(source|src)$/i.test(key) ? 'source' : key === 'id' ? 'EventID' : key;
    return topValues(entries, k, typed)
      .filter((x) => x.v.toLowerCase() !== typed.toLowerCase() || true)
      .map((x) => done(key + ':' + x.v, key + ':' + (/[\s"]/.test(x.v) ? quote(x.v) : x.v), fmt(x.n)));
  }

  // Nom de champ : mots-clés intégrés d'abord, puis champs du fichier
  const p = body.toLowerCase();
  const names = [...BUILTIN, ...(merged ? ['file'] : []), ...[...keys].filter((k) => !BUILTIN.includes(k)).sort()];
  const starts = names.filter((k) => k.toLowerCase().startsWith(p));
  const inside = p.length >= 2 ? names.filter((k) => !k.toLowerCase().startsWith(p) && k.toLowerCase().includes(p)) : [];
  return [...starts, ...inside].slice(0, MAX).map((k) => done(k + ':', k + ':'));
}
