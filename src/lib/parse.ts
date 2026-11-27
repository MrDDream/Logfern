// Parseurs des formats texte : JSON lines, logfmt, syslog (RFC 3164/5424, journalctl),
// journaux d'accès (Nginx/Apache combined), IIS W3C et texte libre avec niveaux.

import { MAX_LINES, type Fields, type Level, type LogEntry, type ParsedLine, type ParseResult } from './types';
import { pad } from './format';
import { cloudTrail, haproxy, parseApacheError, parseCri, parseKlog, parseLogcat, parseMysql, parsePostgres, traefik } from './formats';

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const RE_ISO = /^\[?(\d{4}[-/]\d{2}[-/]\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?: ?(?:Z|[+-]\d{2}:?\d{2}))?)\]?[\s|]*/;
const RE_TONLY = /^\[?(\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,6}))?\]?[\s|]*/;
const RE_LEVEL = /^[[(<]?\s*(TRACE|DEBUG|DBG|INFO|INF|NOTICE|WARN|WARNING|WRN|ERROR|ERR|FATAL|FTL|CRITICAL|CRIT|PANIC|SEVERE|EMERG)\s*[\])>]?(?:\s*[:|-]\s+|\s+|:|$)/i;
const RE_LEVEL_ANY = /\b(TRACE|DEBUG|INFO|NOTICE|WARN|WARNING|ERROR|FATAL|CRITICAL|PANIC|SEVERE)\b/;
const RE_5424 = /^<(\d{1,3})>1 (\S+) (\S+) (\S+) (\S+) (\S+) (-|\[.*?\]) ?(.*)$/;
const RE_3164 = /^(?:<(\d{1,3})>)?([A-Z][a-z]{2} {1,2}\d{1,2} \d{2}:\d{2}:\d{2}) (\S+) ([^\s:[]+)(?:\[(\d+)\])?: ?(.*)$/;
const RE_JISO = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})) (\S+) ([^\s:[]+)(?:\[(\d+)\])?: (.*)$/;
const RE_ACCESS = /^(\S+) (\S+) (\S+) \[([^\]]+)\] "(?:([A-Z]+) (\S+)(?: ([^"]*))?|([^"]*))" (\d{3}) (\S+)(?: "([^"]*)" "([^"]*)")?(.*)$/;

// ---------- Niveaux et dates ----------

export function normLevel(v: unknown): Level | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    // Niveaux numériques façon pino / bunyan
    const n = Number(v);
    if (n >= 60) return 'fatal';
    if (n >= 50) return 'error';
    if (n >= 40) return 'warn';
    if (n >= 30) return 'info';
    if (n >= 20) return 'debug';
    if (n >= 10) return 'trace';
    return null;
  }
  const s = String(v).toLowerCase().replace(/[^a-z]/g, '');
  if (/^(fatal|panic|emerg|emergency|alert|crit|critical|critique|severe|ftl|f)$/.test(s)) return 'fatal';
  if (/^(error|err|eror|erreur|e)$/.test(s)) return 'error';
  if (/^(warn|warning|wrn|avertissement|alerte|w)$/.test(s)) return 'warn';
  if (/^(info|inf|information|informational|notice|i)$/.test(s)) return 'info';
  if (/^(debug|dbg|verbose|d|v)$/.test(s)) return 'debug';
  if (/^(trace|trc|t)$/.test(s)) return 'trace';
  return null;
}

/** Devine un niveau à partir du message, quand le format n'en fournit pas. */
export function guessLevel(msg: string): Level {
  if (/\b(panic|fatal|segfault|kernel panic|out of memory|oom-kill|oom-killer)\b/i.test(msg)) return 'fatal';
  if (/\b(error|errors|err|failed|failure|fail|denied|refused|critical|exception|invalid user)\b/i.test(msg)) return 'error';
  if (/\b(warn|warning|deprecated|degraded|timeout|timed out|retry|retrying|block)\b/i.test(msg)) return 'warn';
  return 'info';
}

/** Convertit un horodatage (ISO, epoch s/ms/µs/ns, format Apache, syslog…) en millisecondes. */
export function parseDate(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') {
    if (v > 1e17) return Math.round(v / 1e6);
    if (v > 1e14) return Math.round(v / 1e3);
    if (v > 1e11) return Math.round(v);
    if (v > 1e8) return Math.round(v * 1000);
    return null;
  }
  const s = String(v).trim();
  let m: RegExpMatchArray | null;
  let d: Date;
  if (/^\d{9,10}(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 1000);
  if (/^\d{12,13}$/.test(s)) return parseInt(s, 10);
  m = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d+))?\s*(Z|[+-]\d{2}:?\d{2})?/);
  if (m) {
    let ms = m[7] ? Math.round(parseFloat('0.' + m[7]) * 1000) : 0;
    if (ms > 999) ms = 999;
    if (m[8]) {
      const tz = m[8] === 'Z' ? 'Z' : m[8].length === 5 ? m[8].slice(0, 3) + ':' + m[8].slice(3) : m[8];
      d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${pad(ms, 3)}${tz}`);
      return isNaN(d.getTime()) ? null : d.getTime();
    }
    d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], ms);
    return isNaN(d.getTime()) ? null : d.getTime();
  }
  m = s.match(/^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})\s*([+-]\d{4})?/);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    if (mo === undefined) return null;
    const tz = m[7] ? m[7].slice(0, 3) + ':' + m[7].slice(3) : '';
    d = new Date(`${m[3]}-${pad(mo + 1)}-${m[1]}T${m[4]}:${m[5]}:${m[6]}${tz}`);
    return isNaN(d.getTime()) ? null : d.getTime();
  }
  m = s.match(/^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (m) {
    // Syslog BSD : pas d'année, on prend l'année courante (ou la précédente si la date est dans le futur)
    const mo = MONTHS[m[1].toLowerCase()];
    if (mo === undefined) return null;
    const now = new Date();
    d = new Date(now.getFullYear(), mo, +m[2], +m[3], +m[4], +m[5]);
    if (d.getTime() - now.getTime() > 2 * 86400000) d.setFullYear(d.getFullYear() - 1);
    return d.getTime();
  }
  d = new Date(s);
  return isNaN(d.getTime()) ? null : d.getTime();
}

// ---------- Accès aux champs ----------

function getField(o: Fields, path: string): unknown {
  if (o[path] !== undefined) return o[path];
  if (path.indexOf('.') < 0) return undefined;
  let cur: unknown = o;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Fields)[part];
  }
  return cur;
}

function firstField(o: Fields, keys: string[]): { k: string; v: unknown } | null {
  for (const k of keys) {
    const v = getField(o, k);
    if (v !== undefined && v !== null && v !== '') return { k, v };
  }
  return null;
}

function parseKV(line: string): { f: Fields; n: number } {
  const f: Fields = {};
  const re = /([A-Za-z_][\w.-]*)=("(?:[^"\\]|\\.)*"|[^\s"]*)/g;
  let n = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    let v: unknown = m[2];
    if (m[2].charAt(0) === '"') {
      try { v = JSON.parse(m[2]); } catch { v = m[2].slice(1, -1); }
    }
    f[m[1]] = v;
    n++;
    if (n > 200) break;
  }
  return { f, n };
}

// ---------- Formats ----------

export function parseLogfmt(line: string): ParsedLine | null {
  if (line.indexOf('=') < 0) return null;
  const kv = parseKV(line);
  if (kv.n < 3) return null;
  const f = kv.f;
  const l = firstField(f, ['level', 'lvl', 'severity']);
  const m = firstField(f, ['msg', 'message']);
  if (!l && !m) return null;
  const t = firstField(f, ['time', 'ts', 'timestamp', 't']);
  const s = firstField(f, ['logger', 'component', 'module', 'service', 'app', 'caller', 'entryPointName']);
  return {
    format: 'logfmt', fields: f, time: t ? parseDate(t.v) : null, level: l ? normLevel(l.v) : null, levelGuess: false,
    msg: m ? String(m.v) : line, source: s ? String(s.v) : null,
  };
}

export function parseJson(line: string): ParsedLine | null {
  let o: unknown;
  try { o = JSON.parse(line); } catch { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const obj = o as Fields;
  const r: ParsedLine = { format: 'json', fields: obj, time: null, timeOnly: false, level: null, levelGuess: false, msg: '', source: null };

  // journald (`journalctl -o json`) : champs en majuscules, heure en microsecondes
  if (obj.MESSAGE !== undefined && (obj.__REALTIME_TIMESTAMP !== undefined || obj.PRIORITY !== undefined || obj._SYSTEMD_UNIT !== undefined)) {
    const us = Number(obj.__REALTIME_TIMESTAMP);
    const pri = obj.PRIORITY === undefined || obj.PRIORITY === '' ? NaN : Number(obj.PRIORITY);
    const src = obj.SYSLOG_IDENTIFIER ?? obj._SYSTEMD_UNIT ?? obj._COMM;
    // MESSAGE est un tableau d'octets quand il n'est pas en UTF-8 valide
    const m = obj.MESSAGE;
    r.format = 'syslog';
    r.time = isNaN(us) ? null : Math.round(us / 1000);
    r.msg = typeof m === 'string' ? m : Array.isArray(m) ? new TextDecoder().decode(new Uint8Array(m as number[])) : JSON.stringify(m);
    r.source = src !== undefined && src !== null ? String(src) : null;
    if (!isNaN(pri)) r.level = sevLevel(pri);
    else { r.level = guessLevel(r.msg); r.levelGuess = true; }
    return r;
  }

  // Enveloppe Docker (json-file) : {"log": "...", "stream": "stdout", "time": "..."}
  if (typeof obj.log === 'string' && (obj.stream !== undefined || obj.time !== undefined) && Object.keys(obj).length <= 5) {
    const inner = parseLine(obj.log.replace(/\r?\n$/, ''));
    r.time = inner.time !== null ? inner.time : parseDate(obj.time);
    r.timeOnly = inner.time !== null && !!inner.timeOnly;
    r.level = inner.level;
    r.levelGuess = inner.levelGuess;
    r.msg = inner.msg;
    r.source = inner.source || (obj.stream ? String(obj.stream) : null);
    r.fields = inner.format === 'json' || inner.format === 'logfmt' ? inner.fields : obj;
    return r;
  }

  const t = firstField(obj, ['time', 'timestamp', 'ts', '@timestamp', '@t', 'date', 'datetime', 'eventTime', 'created_at', 'asctime']);
  if (t) r.time = parseDate(t.v);
  const l = firstField(obj, ['level', 'lvl', 'severity', 'loglevel', 'log.level', 'levelname', '@l', 'Level', 'severity_text']);
  if (l) r.level = normLevel(l.v);
  const m = firstField(obj, ['msg', 'message', '@m', '@mt', 'Message', 'text', 'event', 'error.message', 'err.message']);
  r.msg = m ? (typeof m.v === 'string' ? m.v : JSON.stringify(m.v)) : '';
  const s = firstField(obj, ['logger', 'logger_name', 'name', 'service', 'service.name', 'component', 'module', 'app', 'container_name', 'source', 'tag', 'caller']);
  if (s && typeof s.v !== 'object') r.source = String(s.v);

  if (traefik(obj, r) || cloudTrail(obj, r)) return r;

  // Journaux d'accès structurés (Caddy…) : méthode + URI + statut
  const req = obj.request as Fields | undefined;
  if (req && typeof req === 'object' && req.method) {
    const st = obj.status !== undefined ? obj.status : obj.resp_status;
    r.msg = (r.msg && r.msg !== 'handled request' ? r.msg + ' · ' : '') + req.method + ' ' + String(req.uri || req.url || req.path || '') + (st !== undefined ? ' → ' + st : '');
    if (typeof st === 'number' && (!r.level || r.level === 'info')) {
      if (st >= 500) { r.level = 'error'; r.levelGuess = true; }
      else if (st >= 400) { r.level = 'warn'; r.levelGuess = true; }
    }
  }
  if (!r.level && l === null && obj.err) { r.level = 'error'; r.levelGuess = true; }
  if (!r.msg) r.msg = line.length > 400 ? line.slice(0, 400) + '…' : line;
  return r;
}

function sevLevel(pri: number): Level {
  const s = pri % 8;
  return s <= 2 ? 'fatal' : s === 3 ? 'error' : s === 4 ? 'warn' : s <= 6 ? 'info' : 'debug';
}

function syslogMsg(r: ParsedLine, msg: string): void {
  if (/^[A-Za-z_][\w.-]*=/.test(msg)) {
    const lf = parseLogfmt(msg);
    if (lf) {
      r.msg = lf.msg;
      if (!r.level) r.level = lf.level;
      if (r.fields) r.fields.message = lf.fields;
      if (r.level) return;
    }
  }
  if (!r.msg) {
    const lm = msg.match(RE_LEVEL);
    if (lm && !r.level) { r.level = normLevel(lm[1]); r.msg = msg.slice(lm[0].length); return; }
    r.msg = msg;
  }
  if (!r.level) { r.level = guessLevel(r.msg); r.levelGuess = true; }
}

export function parseSyslog(line: string): ParsedLine | null {
  let m = line.match(RE_5424);
  let r: ParsedLine;
  if (m) {
    r = {
      format: 'syslog', time: parseDate(m[2]), level: sevLevel(+m[1]), levelGuess: false, source: m[4] !== '-' ? m[4] : null, msg: '',
      fields: { host: m[3], app: m[4], pid: m[5], msgid: m[6], priority: +m[1] },
    };
    if (!(r.source === 'haproxy' && haproxy(r, m[8]))) syslogMsg(r, m[8]);
    return r;
  }
  m = line.match(RE_3164);
  if (m) {
    r = {
      format: 'syslog', time: parseDate(m[2]), level: m[1] ? sevLevel(+m[1]) : null, levelGuess: false, source: m[4], msg: '',
      fields: { host: m[3], app: m[4] },
    };
    if (m[5]) r.fields!.pid = m[5];
    if (!(r.source === 'haproxy' && haproxy(r, m[6]))) syslogMsg(r, m[6]);
    return r;
  }
  m = line.match(RE_JISO);
  if (m && !normLevel(m[2])) {
    r = { format: 'syslog', time: parseDate(m[1]), level: null, levelGuess: false, source: m[3], msg: '', fields: { host: m[2], app: m[3] } };
    if (m[4]) r.fields!.pid = m[4];
    if (!(r.source === 'haproxy' && haproxy(r, m[5]))) syslogMsg(r, m[5]);
    return r;
  }
  return null;
}

export function parseAccess(line: string): ParsedLine | null {
  const m = line.match(RE_ACCESS);
  if (!m) return null;
  const st = +m[9];
  const f: Fields = { ip: m[1] };
  if (m[3] !== '-') f.user = m[3];
  if (m[5]) {
    f.method = m[5];
    f.path = m[6];
    if (m[7]) f.protocol = m[7];
  } else f.request = m[8];
  f.status = st;
  f.bytes = m[10] !== '-' ? +m[10] : 0;
  if (m[11] && m[11] !== '-') f.referrer = m[11];
  if (m[12]) f.agent = m[12];
  if (m[13] && m[13].trim()) f.rest = m[13].trim();
  return {
    format: 'access', time: parseDate(m[4]), level: st >= 500 ? 'error' : st >= 400 ? 'warn' : 'info', levelGuess: true,
    source: m[1], msg: (m[5] ? m[5] + ' ' + m[6] : m[8] || '') + ' → ' + st, fields: f,
  };
}

/** IIS (W3C étendu) : colonnes décrites par l'en-tête `#Fields:`. */
export function parseW3C(line: string, fields: string[]): ParsedLine | null {
  const parts = line.split(' ');
  if (parts.length < fields.length - 1) return null;
  const o: Record<string, string> = {};
  fields.forEach((f, i) => {
    if (parts[i] !== undefined && parts[i] !== '-') o[f] = parts[i].replace(/\+/g, ' ');
  });
  const st = +(o['sc-status'] || 0);
  const tm = o.date && o.time ? parseDate(o.date + 'T' + o.time + 'Z') : null;
  return {
    format: 'access', time: tm, level: st >= 500 ? 'error' : st >= 400 ? 'warn' : 'info', levelGuess: true,
    source: o['c-ip'] || o['s-sitename'] || null,
    msg: (o['cs-method'] || '') + ' ' + (o['cs-uri-stem'] || '') + (o['cs-uri-query'] ? '?' + o['cs-uri-query'] : '') + (st ? ' → ' + st : '') + (o['time-taken'] ? ' · ' + o['time-taken'] + ' ms' : ''),
    fields: o,
  };
}

/** Texte libre : `[date] [niveau] [thread] logger - message`, dans le désordre le plus courant. */
export function parseText(line: string): ParsedLine {
  const r: ParsedLine = { format: 'text', time: null, timeOnly: false, level: null, levelGuess: false, source: null, msg: '', fields: null };
  let rest = line;
  let m = rest.match(RE_ISO);
  if (m) {
    r.time = parseDate(m[1]);
    rest = rest.slice(m[0].length);
  } else {
    m = rest.match(RE_TONLY);
    if (m) {
      const d = new Date();
      d.setHours(+m[1], +m[2], +m[3], m[4] ? Math.min(999, Math.round(parseFloat('0.' + m[4]) * 1000)) : 0);
      r.time = d.getTime();
      r.timeOnly = true;
      rest = rest.slice(m[0].length);
    }
  }
  m = rest.match(RE_LEVEL);
  if (!m) {
    // Préfixe avant le niveau : `[module] ERROR …` ou `1234 ERROR …` (pid)
    const pre = rest.match(/^(\[[^\]]{1,48}\]|\d{1,7})\s+/);
    if (pre) {
      const r2 = rest.slice(pre[0].length);
      const m2 = r2.match(RE_LEVEL);
      if (m2) { r.source = pre[1].replace(/^\[|\]$/g, ''); rest = r2; m = m2; }
    }
  }
  if (m) {
    r.level = normLevel(m[1]);
    rest = rest.slice(m[0].length);
  } else {
    const ma = line.slice(0, 160).match(RE_LEVEL_ANY);
    if (ma) r.level = normLevel(ma[1]);
  }
  if (r.time !== null || r.level) {
    let thread: string | null = null;
    const sm = rest.match(/^\[([^\]]{1,48})\]\s*(?:[:-]\s*)?/);
    if (sm) { thread = sm[1]; rest = rest.slice(sm[0].length); }
    const lg = rest.match(/^([\w.$/@<>-]{2,64}) +(?:- |: )/);
    if (lg && (/[./$]/.test(lg[1]) || lg[0].indexOf('- ') >= 0)) {
      r.source = lg[1];
      rest = rest.slice(lg[0].length);
      if (thread) r.fields = { thread };
    } else if (thread && !r.source) r.source = thread;
  }
  rest = rest.replace(/^\s+/, '');
  r.msg = rest === '' ? line : rest;
  if (rest.indexOf('=') > 0) {
    const kv = parseKV(rest);
    if (kv.n >= 2) r.fields = Object.assign(r.fields || {}, kv.f);
  }
  return r;
}

export function parseLine(line: string): ParsedLine {
  const t = line.replace(/^\s+/, '');
  if (t.charAt(0) === '{') {
    const j = parseJson(t);
    if (j) return j;
  }
  // Formats précis d'abord (leur début ressemble à du syslog ou à du texte daté)
  const first = line.charCodeAt(0);
  if (first >= 48 && first <= 57) {
    const k = parseCri(line, parseLine, parseDate) || parsePostgres(line) || parseMysql(line, parseDate) || parseLogcat(line);
    if (k) return k;
  } else if (first === 91) {
    const ap = parseApacheError(line, normLevel);
    if (ap) return ap;
  } else if (/^[IWEFVDA][\d/]/.test(line)) {
    const k = parseKlog(line) || parseLogcat(line);
    if (k) return k;
  }
  const s = parseSyslog(line);
  if (s) return s;
  const a = parseAccess(line);
  if (a) return a;
  if (/^[A-Za-z_][\w.-]*=/.test(line)) {
    const lf = parseLogfmt(line);
    if (lf) return lf;
  }
  return parseText(line);
}

/** Ligne de suite (trace de pile Java/Python, ligne indentée) à rattacher à l'entrée précédente. */
function isContinuation(line: string): boolean {
  return /^\s+\S/.test(line) || /^(at |Caused by|\.\.\. \d+ more|Traceback \(|[\w.$]+(?:Exception|Error)(?::|$))/.test(line);
}

/** Accumulateur ligne à ligne : gère les lignes de suite et l'en-tête IIS `#Fields:`. */
function lineAccumulator() {
  const recs: ParsedLine[] = [];
  let prev: ParsedLine | null = null;
  let w3c: string[] | null = null;
  return {
    recs,
    push(line: string, i: number) {
      if (!line || !line.trim()) return;
      if (line.length > 20000) line = line.slice(0, 20000) + '…';
      if (line.charAt(0) === '#') {
        const fm = line.match(/^#Fields:\s*(.*)$/);
        if (fm) { w3c = fm[1].trim().split(/\s+/); return; }
        if (w3c || /^#(Software|Version|Date|Remark):/.test(line)) return;
      }
      const p = w3c ? parseW3C(line, w3c) || parseLine(line) : parseLine(line);
      if (prev && p.format === 'text' && p.time === null && !p.level && isContinuation(line)) {
        prev.extra!.push(line);
        prev.raw += '\n' + line;
        return;
      }
      p.n = i + 1;
      p.raw = line;
      p.extra = [];
      recs.push(p);
      prev = p;
    },
  };
}

function splitLines(text: string): { lines: string[]; truncated: boolean } {
  const lines = text.split(/\r?\n/);
  return lines.length > MAX_LINES ? { lines: lines.slice(0, MAX_LINES), truncated: true } : { lines, truncated: false };
}

/** Analyse un fichier texte complet, ligne par ligne. */
export function parseAll(text: string): ParseResult {
  const { lines, truncated } = splitLines(text);
  const acc = lineAccumulator();
  for (let i = 0; i < lines.length; i++) acc.push(lines[i], i);
  return buildResult(acc.recs, truncated);
}

/** Variante par lots : rend la main au navigateur et signale l'avancement (0 → 1). */
export async function parseAllAsync(text: string, onProgress: (pct: number) => void, batch = 20000): Promise<ParseResult> {
  const { lines, truncated } = splitLines(text);
  const acc = lineAccumulator();
  for (let i = 0; i < lines.length; i++) {
    acc.push(lines[i], i);
    if (i % batch === batch - 1) {
      onProgress(i / lines.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  onProgress(1);
  return buildResult(acc.recs, truncated);
}

/** Fichier AWS CloudTrail (`{"Records":[…]}` sur une ou plusieurs lignes). Renvoie null sinon. */
export function tryCloudTrail(text: string, max: number): { records: ParsedLine[]; truncated: boolean } | null {
  if (!/^\s*\{\s*"Records"\s*:\s*\[/.test(text.slice(0, 200))) return null;
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return null; }
  const recs = (doc as { Records?: unknown }).Records;
  if (!Array.isArray(recs)) return null;
  const out: ParsedLine[] = [];
  for (let i = 0; i < recs.length && out.length < max; i++) {
    const line = JSON.stringify(recs[i]);
    const p = parseJson(line);
    if (p) { p.raw = line; p.n = i + 1; out.push(p); }
  }
  return out.length ? { records: out, truncated: recs.length > max } : null;
}

/** Normalise une liste d'enregistrements et calcule les statistiques globales. */
export function buildResult(recs: ParsedLine[], truncated: boolean): ParseResult {
  const entries: LogEntry[] = [];
  const res: ParseResult = { entries, fmt: {}, src: {}, lv: {}, tMin: Infinity, tMax: -Infinity, truncated };
  for (let i = 0; i < recs.length; i++) {
    const p = recs[i] as LogEntry;
    if (p.time === undefined || (p.time !== null && (typeof p.time !== 'number' || isNaN(p.time)))) p.time = null;
    p.id = entries.length;
    if (p.n === undefined || p.n === null || isNaN(p.n)) p.n = i + 1;
    p.extra = p.extra || [];
    p.lv = p.level || 'none';
    p.msg = p.msg || '';
    if (!p.raw) p.raw = p.msg;
    if (p.time !== null) {
      if (p.time < res.tMin) res.tMin = p.time;
      if (p.time > res.tMax) res.tMax = p.time;
    }
    res.fmt[p.format] = (res.fmt[p.format] || 0) + 1;
    res.lv[p.lv] = (res.lv[p.lv] || 0) + 1;
    if (p.source) res.src[p.source] = (res.src[p.source] || 0) + 1;
    entries.push(p);
  }
  return res;
}

/** Décode un tampon en texte : UTF-8, ou UTF-16 (BOM ou octets nuls alternés). */
export function decodeText(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4096));
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  let oddZero = 0;
  const n = Math.min(u.length, 2000);
  for (let i = 1; i < n; i += 2) if (u[i] === 0) oddZero++;
  if (n > 40 && oddZero > (n / 2) * 0.8) return new TextDecoder('utf-16le').decode(buf);
  return new TextDecoder('utf-8').decode(buf);
}

// ---------- Outils d'affichage ----------

/** Clé de regroupement : niveau + message où nombres, UUID et hex sont neutralisés. */
export function groupKey(e: LogEntry): string {
  return e.lv + '|' + e.msg.slice(0, 300)
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '‹uuid›')
    .replace(/\b0x[0-9a-f]+\b/gi, '‹hex›')
    .replace(/\b[0-9a-f]{12,}\b/gi, '‹hex›')
    .replace(/\d+(?:[.,]\d+)*/g, '#');
}

export interface Seg { t: string; hit: boolean }

/** Découpe un texte en segments, en marquant les correspondances de `re` (drapeau g requis). */
export function highlight(text: string, re: RegExp | null): Seg[] {
  if (!re) return [{ t: text, hit: false }];
  const out: Seg[] = [];
  let last = 0;
  let guard = 0;
  let m: RegExpExecArray | null;
  re.lastIndex = 0;
  while ((m = re.exec(text)) && guard++ < 60) {
    if (m[0] === '') { re.lastIndex++; continue; }
    if (m.index > last) out.push({ t: text.slice(last, m.index), hit: false });
    out.push({ t: m[0], hit: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last), hit: false });
  return out.length ? out : [{ t: text, hit: false }];
}

export type ValueKind = 'str' | 'num' | 'bool' | 'null' | 'obj';
export interface FlatField { k: string; v: string; kind: ValueKind; depth: number }

/** Aplatit un objet en lignes clé / valeur indentées pour le panneau de détail. */
export function flatten(v: unknown, key: string | null, depth: number, out: FlatField[]): void {
  if (out.length > 500) return;
  if (v !== null && typeof v === 'object') {
    const isArr = Array.isArray(v);
    const keys = Object.keys(v);
    if (key !== null) out.push({ k: key, v: isArr ? '[' + keys.length + ']' : '{' + keys.length + '}', kind: 'obj', depth });
    for (const k of keys) flatten((v as Fields)[k], isArr ? '[' + k + ']' : k, key === null ? depth : depth + 1, out);
    return;
  }
  const kind: ValueKind = v === null ? 'null' : typeof v === 'number' ? 'num' : typeof v === 'boolean' ? 'bool' : 'str';
  let str = v === null ? 'null' : String(v);
  if (str.length > 3000) str = str.slice(0, 3000) + '…';
  out.push({ k: key === null ? 'value' : key, v: str, kind, depth });
}
