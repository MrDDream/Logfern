// Statistiques des entrées filtrées : valeurs les plus fréquentes par source, message et champ.

import { groupKey } from './parse';
import { fieldValue } from './query';
import type { LogEntry } from './types';

export interface StatRow { value: string; count: number; /** Terme de recherche qui isole cette valeur. */ term: string | null; sample?: LogEntry }
export interface Facet { id: string; /** Nom de champ affiché tel quel, sinon clé de traduction (source, message, file). */ field: string | null; rows: StatRow[]; distinct: number }

/** Champs dont la répartition est utile quand ils existent dans le fichier. */
const FIELDS = [
  'status', 'sc-status', 'method', 'cs-method', 'path', 'cs-uri-stem', 'ip', 'c-ip', 'request.method', 'request.uri', 'request.remote_ip',
  'EventID', 'Computer', 'TargetUserName', 'IpAddress', 'host', 'app', 'user', 'name', 'err.type',
];

const quoteEq = (key: string, v: string) => key + ':="' + v.replace(/(["\\])/g, '\\$1') + '"';

function top(map: Map<string, { n: number; e: LogEntry }>, n: number, term: (v: string, e: LogEntry) => string | null): StatRow[] {
  return [...map.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, n)
    .map(([value, x]) => ({ value, count: x.n, term: term(value, x.e), sample: x.e }));
}

function bump(map: Map<string, { n: number; e: LogEntry }>, k: string, e: LogEntry) {
  const x = map.get(k);
  if (x) x.n++; else map.set(k, { n: 1, e });
}

export function computeStats(entries: LogEntry[], keys: ReadonlySet<string>, n = 8): Facet[] {
  const src = new Map<string, { n: number; e: LogEntry }>();
  const msg = new Map<string, { n: number; e: LogEntry }>();
  const file = new Map<string, { n: number; e: LogEntry }>();
  const fields = FIELDS.filter((k) => keys.has(k));
  const maps = fields.map(() => new Map<string, { n: number; e: LogEntry }>());

  for (const e of entries) {
    if (e.source) bump(src, e.source, e);
    if (e.file) bump(file, e.file, e);
    if (!e.gk) e.gk = groupKey(e);
    bump(msg, e.gk, e);
    for (let i = 0; i < fields.length; i++) {
      let v = fieldValue(e, fields[i]);
      if (v === undefined || v === null || v === '' || typeof v === 'object') continue;
      // Chemins : sans la chaîne de requête, pour regrouper
      if (/path|uri/.test(fields[i])) v = String(v).split('?')[0];
      bump(maps[i], String(v).slice(0, 200), e);
    }
  }

  const out: Facet[] = [];
  if (file.size > 1) out.push({ id: 'file', field: null, rows: top(file, n, (v) => quoteEq('file', v)), distinct: file.size });
  if (src.size) out.push({ id: 'source', field: null, rows: top(src, n, (v) => quoteEq('source', v)), distinct: src.size });
  // Messages : la valeur affichée est un exemple du groupe ; pas de terme simple pour l'isoler
  out.push({ id: 'message', field: null, rows: top(msg, n, () => null).map((r) => ({ ...r, value: r.sample!.msg.slice(0, 160) })), distinct: msg.size });
  fields.forEach((k, i) => {
    if (maps[i].size) out.push({ id: 'f:' + k, field: k, rows: top(maps[i], n, (v) => (/path|uri/.test(k) ? k + ':"' + v.replace(/(["\\])/g, '\\$1') + '"' : quoteEq(k, v))), distinct: maps[i].size });
  });
  return out;
}
