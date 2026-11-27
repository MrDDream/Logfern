// Export structuré des entrées filtrées : CSV (tableur) et JSON.

import type { LogEntry } from './types';

const iso = (ms: number | null) => (ms === null ? '' : new Date(ms).toISOString());

/** Cellule CSV : guillemets si nécessaire, et neutralisation des formules (=, +, -, @) pour les tableurs. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** CSV avec en-tête ; la colonne `file` n'apparaît que dans la vue fusionnée. */
export function toCsv(entries: LogEntry[]): string {
  const withFile = entries.some((e) => e.file);
  const head = ['line', 'time', 'level', ...(withFile ? ['file'] : []), 'source', 'message'];
  const rows = entries.map((e) => [e.n, iso(e.time), e.lv === 'none' ? '' : e.lv, ...(withFile ? [e.file ?? ''] : []), e.source ?? '', e.full || e.msg].map(cell).join(','));
  // BOM : Excel reconnaît ainsi l'UTF-8
  return '﻿' + [head.join(','), ...rows].join('\r\n') + '\r\n';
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
