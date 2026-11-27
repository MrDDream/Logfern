// Export structuré des entrées filtrées : CSV (tableur) et JSON.

import type { LogEntry } from './types';

const iso = (ms: number | null) => (ms === null ? '' : new Date(ms).toISOString());

/** Cellule CSV : guillemets si nécessaire, et neutralisation des formules (=, +, -, @) pour les tableurs. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** Nombre maximal de colonnes de champs dans le CSV (les champs les plus fréquents d'abord). */
const MAX_FIELD_COLUMNS = 40;
const FIXED = ['line', 'time', 'level', 'file', 'source', 'event_id', 'message'];

/** Champs d'une entrée à exporter en colonnes : données de l'événement Windows, sinon champs de premier niveau. */
function fieldsOf(e: LogEntry): Record<string, unknown> | null {
  if (e.win) return e.win.data;
  return e.fields && typeof e.fields === 'object' && !Array.isArray(e.fields) ? e.fields as Record<string, unknown> : null;
}

const fieldCell = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

/**
 * CSV avec en-tête. Les colonnes `file` (vue fusionnée) et `event_id` (Windows) n'apparaissent que si elles
 * servent ; chaque champ fréquent a sa colonne, pour filtrer et trier dans un tableur.
 */
export function toCsv(entries: LogEntry[]): string {
  const withFile = entries.some((e) => e.file);
  const withId = entries.some((e) => e.win && e.win.id);
  const freq = new Map<string, number>();
  for (const e of entries) {
    const fl = fieldsOf(e);
    if (fl) for (const k of Object.keys(fl)) if (fl[k] !== '' && fl[k] !== null && fl[k] !== undefined) freq.set(k, (freq.get(k) || 0) + 1);
  }
  const cols = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_FIELD_COLUMNS).map(([k]) => k);
  // Un champ portant le nom d'une colonne fixe est préfixé, pour garder un en-tête sans doublon
  const head = ['line', 'time', 'level', ...(withFile ? ['file'] : []), 'source', ...(withId ? ['event_id'] : []), 'message', ...cols.map((k) => (FIXED.includes(k) ? 'field_' + k : k))];
  const rows = entries.map((e) => {
    const fl = fieldsOf(e);
    return [e.n, iso(e.time), e.lv === 'none' ? '' : e.lv, ...(withFile ? [e.file ?? ''] : []), e.source ?? '', ...(withId ? [e.win?.id ?? ''] : []), e.full || e.msg,
      ...cols.map((k) => fieldCell(fl?.[k]))].map(cell).join(',');
  });
  // BOM : Excel reconnaît ainsi l'UTF-8
  return '﻿' + [head.join(','), ...rows].join('\r\n') + '\r\n';
}

/** Fichier d'export des entrées : texte brut (XML si ce sont des événements Windows en XML), CSV ou JSON. */
export function exportFile(format: 'text' | 'csv' | 'json', entries: LogEntry[], base: string): { name: string; body: string; type: string } {
  if (format === 'csv') return { name: base + '.csv', body: toCsv(entries), type: 'text/csv' };
  if (format === 'json') return { name: base + '.json', body: toJson(entries), type: 'application/json' };
  const xml = entries.length > 0 && entries[0].format === 'windows' && entries[0].raw.charAt(0) === '<';
  const lines = entries.map((e) => e.raw).join('\n');
  return xml
    ? { name: base + '.xml', body: '<?xml version="1.0" encoding="utf-8"?>\n<Events>\n' + lines + '\n</Events>\n', type: 'application/xml' }
    : { name: base + '.log', body: lines + '\n', type: 'text/plain' };
}

export function toJson(entries: LogEntry[]): string {
  return JSON.stringify(entries.map((e) => ({
    line: e.n,
    time: e.time === null ? null : iso(e.time),
    level: e.lv === 'none' ? null : e.lv,
    ...(e.file ? { file: e.file } : {}),
    source: e.source,
    message: e.full || e.msg,
    ...(e.fields ? { fields: e.fields } : {}),
    ...(e.extra.length ? { extra: e.extra } : {}),
  })), null, 2) + '\n';
}
