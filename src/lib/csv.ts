// CSV et TSV : lecture des lignes (guillemets, champs sur plusieurs lignes) et reconnaissance d'un
// fichier de log tabulaire quelconque, dont chaque colonne devient un champ filtrable.

import { guessLevel, normLevel, parseDate } from './parse';
import type { Fields, ParsedLine } from './types';

export function parseCsv(text: string, delim: string, maxRows: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text.charAt(i);
    if (q) {
      if (c === '"') {
        if (text.charAt(i + 1) === '"') { f += '"'; i += 2; continue; }
        q = false; i++; continue;
      }
      f += c; i++; continue;
    }
    if (c === '"' && f === '') { q = true; i++; continue; }
    if (c === delim) { row.push(f); f = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') {
      row.push(f); rows.push(row); row = []; f = ''; i++;
      if (rows.length >= maxRows) break;
      continue;
    }
    f += c; i++;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, '');
const TIME = ['time', 'timestamp', 'date', 'datetime', '@timestamp', 'ts', 'when', 'created', 'createdat', 'eventtime', 'logtime', 'heure', 'horodatage'];
const LEVEL = ['level', 'severity', 'lvl', 'loglevel', 'priority', 'niveau', 'gravite', 'gravité'];
const MESSAGE = ['message', 'msg', 'text', 'description', 'log', 'event', 'details', 'detail', 'libelle', 'libellé'];
const SOURCE = ['source', 'logger', 'service', 'component', 'module', 'app', 'application', 'host', 'hostname', 'category', 'name', 'process'];

const find = (head: string[], names: string[]) => head.findIndex((h) => names.includes(norm(h)));

/**
 * Reconnaît un CSV ou TSV avec ligne d'en-tête dont une colonne au moins est une date, un niveau ou un message.
 * Renvoie null sinon (le fichier sera lu comme du texte).
 */
export function tryCsv(text: string, max: number): { records: ParsedLine[]; truncated: boolean } | null {
  const t = text.replace(/^﻿/, '');
  const nl = t.indexOf('\n');
  if (nl < 0) return null;
  const first = t.slice(0, nl).replace(/\r$/, '');
  if (first.length > 4000 || first.startsWith('{') || first.startsWith('<')) return null;
  const count = (d: string) => first.split(d).length;
  const delim = count('\t') >= 3 ? '\t' : count(';') > count(',') ? ';' : ',';
  const head = (parseCsv(first, delim, 1)[0] || []).map((h) => h.trim());
  // En-tête plausible : au moins 3 colonnes nommées, distinctes, sans valeur ressemblant à une donnée
  if (head.length < 3 || head.some((h) => h === '' || h.length > 60 || /^-?\d+([.,]\d+)?$/.test(h))) return null;
  if (new Set(head.map(norm)).size !== head.length) return null;
  const iTime = find(head, TIME);
  const iLevel = find(head, LEVEL);
  const iMsg = find(head, MESSAGE);
  const iSrc = find(head, SOURCE);
  if (iTime < 0 && iLevel < 0 && iMsg < 0) return null;

  const rows = parseCsv(t.slice(nl + 1), delim, max + 1);
  // Les lignes doivent avoir (presque toutes) le même nombre de colonnes que l'en-tête
  const sample = rows.slice(0, 50);
  if (!sample.length || sample.filter((r) => r.length === head.length).length < sample.length * 0.8) return null;

  const records: ParsedLine[] = [];
  for (let i = 0; i < rows.length && records.length < max; i++) {
    const row = rows[i];
    if (row.length === 1 && row[0].trim() === '') continue;
    const fields: Fields = {};
    head.forEach((h, k) => { if (row[k] !== undefined && row[k] !== '') fields[h] = row[k]; });
    // Message : la colonne dédiée, sinon les autres colonnes réunies
    const msg = iMsg >= 0 ? row[iMsg] ?? '' : head.map((h, k) => (k === iTime || k === iLevel || k === iSrc || !row[k] ? '' : h + '=' + row[k])).filter(Boolean).join(' · ');
    const level = iLevel >= 0 ? normLevel(row[iLevel]) : null;
    records.push({
      format: 'text', time: iTime >= 0 ? parseDate(row[iTime]) : null, level: level ?? (iLevel < 0 && msg ? guessLevel(msg) : null), levelGuess: level === null && iLevel < 0,
      source: iSrc >= 0 && row[iSrc] ? row[iSrc] : null, msg, fields, raw: row.join(delim === '\t' ? '\t' : ' | ').replace(/\r?\n/g, ' ↵ '), n: i + 2,
    });
  }
  return records.length ? { records, truncated: rows.length > max } : null;
}
