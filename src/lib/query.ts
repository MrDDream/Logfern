// Recherche avancée (mode texte) : termes séparés par des espaces (tous requis),
// "phrase exacte", -exclusion, et filtres par champ : level:error, source:nginx, status:>=500.

import { escapeRe, type Lang } from './format';
import { displayMsg } from './display';
import { normLevel } from './parse';
import type { LevelKey, LogEntry } from './types';

/** `:` contient, `=` égal, puis comparaisons numériques. */
type Op = ':' | '=' | '>' | '>=' | '<' | '<=';

interface Term {
  neg: boolean;
  /** null : recherche dans tout le texte de l'entrée. */
  key: string | null;
  op: Op;
  value: string;
  re: RegExp;
}

export interface Query { terms: Term[]; /** Motif de surlignage des termes positifs, ou null. */ highlight: RegExp | null }

/** Mots-clés toujours reconnus, en plus des champs présents dans le fichier. */
const BUILTIN = new Set(['level', 'lvl', 'source', 'src', 'msg', 'message', 'file', 'line', 'id']);
const RANK: Record<LevelKey, number> = { none: 0, trace: 1, debug: 2, info: 3, warn: 4, error: 5, fatal: 6 };

const TOKEN = /(-?)(?:([A-Za-z_@][\w.@-]*):(>=|<=|>|<|=)?)?(?:"((?:[^"\\]|\\.)*)"|(\S+))/g;

/** Met une valeur entre guillemets pour l'insérer telle quelle dans une recherche. */
export function quote(v: string): string {
  return '"' + v.replace(/(["\\])/g, '\\$1') + '"';
}

/**
 * @param knownKeys noms de champs présents dans le fichier : `clé:valeur` n'est interprété que si
 *   la clé est connue, donc `postgres:5432` ou `http://…` restent du texte.
 */
export function parseQuery(input: string, knownKeys: ReadonlySet<string>): Query {
  const terms: Term[] = [];
  const marks: string[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(input))) {
    const neg = m[1] === '-';
    let key: string | null = m[2] ?? null;
    let op: Op = (m[3] as Op | undefined) ?? ':';
    let value = m[4] !== undefined ? m[4].replace(/\\(["\\])/g, '$1') : m[5];
    if (key !== null && !BUILTIN.has(key.toLowerCase()) && !knownKeys.has(key)) {
      // Clé inconnue : tout le jeton est du texte
      value = m[0].slice(neg ? 1 : 0).replace(/^"|"$/g, '');
      key = null;
      op = ':';
    }
    if (value === '' || (key === null && value === '-')) continue;
    const re = new RegExp(escapeRe(value), 'i');
    terms.push({ neg, key: key && BUILTIN.has(key.toLowerCase()) ? key.toLowerCase() : key, op, value, re });
    if (!neg && (key === null || /^(msg|message)$/i.test(key))) marks.push(escapeRe(value));
  }
  return { terms, highlight: marks.length ? new RegExp(marks.join('|'), 'gi') : null };
}

function compare(a: number, op: Op, b: number): boolean {
  return op === '>' ? a > b : op === '>=' ? a >= b : op === '<' ? a < b : op === '<=' ? a <= b : a === b;
}

/** Valeur d'un champ : champs structurés, puis données et en-tête de l'événement Windows. */
export function fieldValue(e: LogEntry, key: string): unknown {
  let cur: unknown = e.fields;
  if (cur && typeof cur === 'object') {
    const o = cur as Record<string, unknown>;
    if (o[key] !== undefined) return o[key];
    if (key.includes('.')) {
      for (const part of key.split('.')) {
        if (cur === null || typeof cur !== 'object') { cur = undefined; break; }
        cur = (cur as Record<string, unknown>)[part];
      }
      if (cur !== undefined) return cur;
    }
  }
  if (e.win) return e.win.data[key] ?? (e.win.system as Record<string, unknown>)[key];
  return undefined;
}

function matchTerm(t: Term, e: LogEntry, lang: Lang): boolean {
  switch (t.key) {
    case null:
      return t.re.test(e.raw) || t.re.test(e.msg) || (!!e.win && !e.full && t.re.test(displayMsg(e, lang)));
    case 'msg':
    case 'message':
      return t.re.test(e.msg) || (!!e.win && t.re.test(displayMsg(e, lang)));
    case 'level':
    case 'lvl': {
      const want: LevelKey | null = t.value.toLowerCase() === 'none' ? 'none' : normLevel(t.value);
      if (!want) return false;
      return t.op === ':' || t.op === '=' ? e.lv === want : compare(RANK[e.lv], t.op, RANK[want]);
    }
    case 'source':
    case 'src':
      return !!e.source && (t.op === '=' ? e.source.toLowerCase() === t.value.toLowerCase() : t.re.test(e.source));
    case 'file':
      return !!e.file && t.re.test(e.file);
    case 'line':
      return compare(e.n, t.op, Number(t.value));
    case 'id':
      // ID d'événement Windows : égalité stricte (id:4625 ne doit pas attraper 46250), ou comparaison
      if (!e.win) return false;
      return t.op === ':' || t.op === '=' ? e.win.id === t.value : compare(Number(e.win.id), t.op, Number(t.value));
    default: {
      const v = fieldValue(e, t.key);
      if (v === undefined || v === null) return false;
      if (t.op === '=') return String(v).toLowerCase() === t.value.toLowerCase();
      if (t.op !== ':') return compare(Number(v), t.op, Number(t.value));
      return t.re.test(typeof v === 'object' ? JSON.stringify(v) : String(v));
    }
  }
}

export function matchQuery(q: Query, e: LogEntry, lang: Lang): boolean {
  for (const t of q.terms) if (matchTerm(t, e, lang) === t.neg) return false;
  return true;
}

/** Noms de champs présents dans le fichier (échantillonnés sur les gros fichiers). */
export function collectKeys(entries: LogEntry[]): Set<string> {
  const keys = new Set<string>();
  const step = Math.max(1, Math.floor(entries.length / 4000));
  for (let i = 0; i < entries.length; i += step) {
    const e = entries[i];
    if (e.win) {
      for (const k in e.win.data) keys.add(k);
      for (const k in e.win.system) keys.add(k);
    } else if (e.fields) {
      for (const k in e.fields) {
        keys.add(k);
        const v = e.fields[k];
        // Un niveau d'imbrication : request.method, err.message…
        if (v && typeof v === 'object' && !Array.isArray(v)) for (const k2 in v as object) keys.add(k + '.' + k2);
      }
    }
  }
  return keys;
}
