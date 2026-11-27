// Formats supplémentaires reconnus ligne par ligne : Kubernetes (CRI, klog), logcat Android,
// journal d'erreurs Apache, PostgreSQL, MySQL, HAProxy, et enregistrements JSON Traefik / CloudTrail.
// Chaque fonction renvoie null si la ligne n'est pas à ce format.

import { pad } from './format';
import type { Fields, Level, ParsedLine } from './types';

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const byStatus = (st: number): Level => (st >= 500 ? 'error' : st >= 400 ? 'warn' : 'info');

/** Date sans année (klog, logcat) : année courante, ou précédente si la date tombe dans le futur. */
function noYear(month: number, day: number, h: number, mi: number, s: number, ms: number): number {
  const now = new Date();
  const d = new Date(now.getFullYear(), month, day, h, mi, s, ms);
  if (d.getTime() - now.getTime() > 2 * 86400000) d.setFullYear(d.getFullYear() - 1);
  return d.getTime();
}

const frac = (f: string | undefined) => (f ? Math.min(999, Math.round(parseFloat('0.' + f) * 1000)) : 0);

// ---------- Kubernetes ----------

const RE_CRI = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})) (stdout|stderr) ([FP]) (.*)$/;

/** Journal de conteneur CRI (containerd, CRI-O) : `heure flux F|P message`. Le message est ré-analysé. */
export function parseCri(line: string, inner: (l: string) => ParsedLine, date: (v: unknown) => number | null): ParsedLine | null {
  const m = line.match(RE_CRI);
  if (!m) return null;
  const r = inner(m[4]);
  if (r.time === null || r.timeOnly) { r.time = date(m[1]); r.timeOnly = false; }
  if (!r.source) r.source = m[2];
  if (!r.level && m[2] === 'stderr') { r.level = 'error'; r.levelGuess = true; }
  return r;
}

const RE_KLOG = /^([IWEF])(\d{2})(\d{2}) (\d{2}):(\d{2}):(\d{2})\.(\d+)\s+(\d+) ([^\s:]+:\d+)\] (.*)$/;

/** klog (kubelet, kube-apiserver…) : `E1127 10:12:03.123456    1 fichier.go:42] message`. */
export function parseKlog(line: string): ParsedLine | null {
  const m = line.match(RE_KLOG);
  if (!m) return null;
  const level = ({ I: 'info', W: 'warn', E: 'error', F: 'fatal' } as Record<string, Level>)[m[1]];
  return {
    format: 'text', time: noYear(+m[2] - 1, +m[3], +m[4], +m[5], +m[6], frac(m[7])), level, levelGuess: false,
    source: m[9], msg: m[10], fields: { pid: m[8] },
  };
}

// ---------- Android ----------

const RE_LOGCAT = /^(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\.(\d{3})\s+(\d+)\s+(\d+) ([VDIWEFA]) (.*?)\s*: (.*)$/;
const RE_LOGCAT_BRIEF = /^([VDIWEFA])\/(.+?)\(\s*(\d+)\): (.*)$/;
const LOGCAT_LEVEL: Record<string, Level> = { V: 'trace', D: 'debug', I: 'info', W: 'warn', E: 'error', F: 'fatal', A: 'fatal' };

/** logcat Android, formats `threadtime` (par défaut) et `brief`. */
export function parseLogcat(line: string): ParsedLine | null {
  let m = line.match(RE_LOGCAT);
  if (m) {
    return {
      format: 'text', time: noYear(+m[1] - 1, +m[2], +m[3], +m[4], +m[5], +m[6]), level: LOGCAT_LEVEL[m[9]], levelGuess: false,
      source: m[10] || null, msg: m[11], fields: { pid: m[7], tid: m[8] },
    };
  }
  m = line.match(RE_LOGCAT_BRIEF);
  if (m) return { format: 'text', time: null, level: LOGCAT_LEVEL[m[1]], levelGuess: false, source: m[2].trim(), msg: m[4], fields: { pid: m[3] } };
  return null;
}

// ---------- Apache (journal d'erreurs) ----------

const RE_APACHE_ERR = /^\[\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d+))? (\d{4})\] \[([\w-]*):(\w+)\] \[pid (\d+)(?::tid (\d+))?\](?: \[client ([^\]]+)\])? (.*)$/;

export function parseApacheError(line: string, level: (v: unknown) => Level | null): ParsedLine | null {
  const m = line.match(RE_APACHE_ERR);
  if (!m) return null;
  const mo = MONTHS[m[1].toLowerCase()];
  if (mo === undefined) return null;
  const f: Fields = { pid: m[10] };
  if (m[11]) f.tid = m[11];
  if (m[12]) f.client = m[12];
  return {
    format: 'text', time: new Date(+m[7], mo, +m[2], +m[3], +m[4], +m[5], frac(m[6])).getTime(),
    level: level(m[9].replace(/\d+$/, '')), levelGuess: false, source: m[8] || 'apache', msg: m[13], fields: f,
  };
}

// ---------- Bases de données ----------

const RE_PG = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))? ([A-Z]{2,5}|[+-]\d{2,4}) \[(\d+)\](?: \S+@\S+)? (LOG|ERROR|FATAL|PANIC|WARNING|NOTICE|INFO|DEBUG\d?|STATEMENT|DETAIL|HINT|CONTEXT):\s+(.*)$/;
const PG_LEVEL: Record<string, Level> = { LOG: 'info', INFO: 'info', NOTICE: 'info', WARNING: 'warn', ERROR: 'error', FATAL: 'fatal', PANIC: 'fatal' };

/** PostgreSQL : `2026-11-27 10:12:03.123 UTC [1234] ERROR:  message`. */
export function parsePostgres(line: string): ParsedLine | null {
  const m = line.match(RE_PG);
  if (!m) return null;
  // Fuseau : UTC/GMT et décalages numériques sont gérés ; les autres abréviations sont lues en heure locale
  const zone = /^(UTC|GMT)$/.test(m[4]) ? 'Z' : /^[+-]/.test(m[4]) ? (m[4].length === 3 ? m[4] + ':00' : m[4].slice(0, 3) + ':' + m[4].slice(3)) : '';
  const t = new Date(m[1] + 'T' + m[2] + '.' + pad(frac(m[3]), 3) + zone).getTime();
  const sev = m[6];
  // DETAIL, HINT, STATEMENT… complètent le message précédent
  const extra = !(sev in PG_LEVEL) && !/^DEBUG/.test(sev);
  return {
    format: 'text', time: isNaN(t) ? null : t, level: PG_LEVEL[sev] ?? (extra ? 'info' : 'debug'), levelGuess: false,
    source: 'postgres', msg: extra ? sev + ': ' + m[7] : m[7], fields: { pid: m[5] },
  };
}

const RE_MYSQL = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) (\d+) \[(\w+)\](?: \[(MY-\d+)\] \[(\w+)\])? (.*)$/;

/** MySQL / MariaDB : `2026-11-27T10:12:03.123456Z 0 [ERROR] [MY-010123] [Server] message`. */
export function parseMysql(line: string, date: (v: unknown) => number | null): ParsedLine | null {
  const m = line.match(RE_MYSQL);
  if (!m) return null;
  const level = ({ note: 'info', system: 'info', warning: 'warn', error: 'error' } as Record<string, Level>)[m[3].toLowerCase()] ?? null;
  const f: Fields = { thread: m[2] };
  if (m[4]) f.code = m[4];
  return { format: 'text', time: date(m[1]), level, levelGuess: false, source: m[5] ? 'mysql.' + m[5] : 'mysqld', msg: m[6], fields: f };
}

// ---------- HAProxy (message syslog) ----------

const RE_HAPROXY = /^(\S+):(\d+) \[[^\]]+\] (\S+) (\S+)\/(\S+) ([\d/+-]+) (\d{3}) (\d+) \S+ \S+ (\S+) [\d/]+ [\d/]+ "(?:([A-Z]+) (\S+)[^"]*|[^"]*)"/;

/** Complète une entrée syslog émise par HAProxy (format HTTP) : méthode, chemin, statut. */
export function haproxy(r: ParsedLine, msg: string): boolean {
  const m = msg.match(RE_HAPROXY);
  if (!m) return false;
  const st = +m[7];
  r.msg = (m[10] ? m[10] + ' ' + m[11] : '') + ' → ' + st;
  r.level = byStatus(st);
  r.levelGuess = true;
  r.fields = { ...r.fields, ip: m[1], frontend: m[3], backend: m[4], server: m[5], timers: m[6], status: st, bytes: +m[8], termination: m[9], ...(m[10] ? { method: m[10], path: m[11] } : {}) };
  return true;
}

// ---------- JSON : Traefik et CloudTrail ----------

/** Journal d'accès Traefik en JSON. */
export function traefik(obj: Fields, r: ParsedLine): boolean {
  if (obj.RequestMethod === undefined || obj.DownstreamStatus === undefined) return false;
  const st = Number(obj.DownstreamStatus);
  r.msg = String(obj.RequestMethod) + ' ' + String(obj.RequestPath ?? '') + ' → ' + st;
  r.level = byStatus(st);
  r.levelGuess = true;
  const src = obj.ServiceName ?? obj.RouterName ?? obj.ClientHost;
  r.source = src !== undefined ? String(src) : null;
  return true;
}

/** Enregistrement AWS CloudTrail. */
export function cloudTrail(obj: Fields, r: ParsedLine): boolean {
  if (obj.eventSource === undefined || obj.eventName === undefined || obj.eventVersion === undefined) return false;
  const err = obj.errorCode !== undefined;
  r.msg = String(obj.eventName) + (err ? ' — ' + String(obj.errorCode) + (obj.errorMessage ? ': ' + String(obj.errorMessage) : '') : '');
  r.source = String(obj.eventSource);
  r.level = err ? 'error' : 'info';
  r.levelGuess = true;
  return true;
}
