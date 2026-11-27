// Format personnalisé : quand la détection automatique ne suffit pas, l'utilisateur décrit ses lignes
// par une expression régulière à groupes nommés (time, level, source, message ; les autres deviennent des champs).

import { buildResult, guessLevel, normLevel, parseDate } from './parse';
import { toLoadedData, type LoadedData } from './load';
import type { Fields, LogEntry, ParsedLine } from './types';

export interface CustomFormat { name: string; pattern: string }

/** Exemples proposés dans la fenêtre de réglage. */
export const FORMAT_PRESETS: CustomFormat[] = [
  { name: 'date [LEVEL] source: message', pattern: String.raw`^(?<time>\S+ \S+) \[(?<level>\w+)\] (?<source>[^:]+): (?<message>.*)$` },
  { name: 'date LEVEL message', pattern: String.raw`^(?<time>\S+)\s+(?<level>[A-Za-z]+)\s+(?<message>.*)$` },
  { name: 'source | date | LEVEL | message', pattern: String.raw`^(?<source>[^|]+?) \| (?<time>[^|]+?) \| (?<level>\w+) \| (?<message>.*)$` },
];

/** Compile le motif ; renvoie le message d'erreur du moteur s'il est invalide ou sans groupe nommé utile. */
export function compileFormat(pattern: string): { re: RegExp } | { error: string } {
  if (!pattern.trim()) return { error: '' };
  let re: RegExp;
  try { re = new RegExp(pattern); } catch (e) { return { error: (e as Error).message }; }
  if (!/\(\?<(time|level|source|message|msg)>/.test(pattern)) return { error: 'groups' };
  return { re };
}

/** Applique le motif à une ligne ; null si elle ne correspond pas. */
export function parseWith(re: RegExp, line: string): ParsedLine | null {
  const m = re.exec(line);
  if (!m || !m.groups) return null;
  const g = m.groups;
  const msg = g.message ?? g.msg ?? line;
  const level = g.level !== undefined ? normLevel(g.level) : null;
  const fields: Fields = {};
  for (const k of Object.keys(g)) if (!/^(time|level|source|message|msg)$/.test(k) && g[k] !== undefined && g[k] !== '') fields[k] = g[k];
  return {
    format: 'text', time: g.time !== undefined ? parseDate(g.time) : null, level: level ?? (g.level === undefined ? guessLevel(msg) : null), levelGuess: g.level === undefined,
    source: g.source !== undefined && g.source.trim() !== '' ? g.source.trim() : null, msg, fields: Object.keys(fields).length ? fields : null,
  };
}

/** Part des lignes (0 à 1) que le motif reconnaît, sur un échantillon du début du fichier. */
export function matchRate(re: RegExp, entries: LogEntry[], sample = 60): number {
  const list = entries.slice(0, sample);
  if (!list.length) return 0;
  return list.filter((e) => re.test(e.raw.split('\n')[0])).length / list.length;
}

/** Ré-analyse un fichier déjà chargé avec le motif ; les lignes non reconnues sont gardées telles quelles. */
export function applyFormat(data: LoadedData, re: RegExp): LoadedData {
  const records: ParsedLine[] = data.entries.map((e) => {
    const [first, ...rest] = e.raw.split('\n');
    const p = parseWith(re, first);
    if (!p) return { ...e, gk: undefined };
    return { ...p, raw: e.raw, n: e.n, extra: rest.length ? rest : e.extra };
  });
  return { ...toLoadedData(buildResult(records, false), data.fileName, data.fileSize, null, data.notice), merged: data.merged };
}
