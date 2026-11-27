import { describe, expect, it } from 'vitest';
import { groupKey, highlight, normLevel, parseAll, parseDate, parseLine } from './parse';
import { tryWindowsText } from './windows';
import { makeSample } from './samples';
import { computeView, ALL_LEVELS } from './view';

describe('normLevel', () => {
  it('reconnaît les libellés et les niveaux numériques pino', () => {
    expect(normLevel('WARNING')).toBe('warn');
    expect(normLevel('err')).toBe('error');
    expect(normLevel(30)).toBe('info');
    expect(normLevel('60')).toBe('fatal');
    expect(normLevel('bidule')).toBeNull();
  });
});

describe('parseDate', () => {
  it('gère ISO, epoch et format Apache', () => {
    expect(parseDate('2026-11-27T10:12:03Z')).toBe(Date.UTC(2026, 10, 27, 10, 12, 3));
    expect(parseDate(1764238323)).toBe(1764238323000);
    expect(parseDate('27/Nov/2026:10:12:03 +0000')).toBe(Date.UTC(2026, 10, 27, 10, 12, 3));
  });
});

describe('parseLine', () => {
  it('texte avec niveau, thread et logger', () => {
    const r = parseLine('2026-11-27 10:12:03,120 ERROR [main] c.d.db.Pool - Connexion refusée');
    expect(r.format).toBe('text');
    expect(r.level).toBe('error');
    expect(r.source).toBe('c.d.db.Pool');
    expect(r.msg).toBe('Connexion refusée');
  });

  it('JSON lines (pino)', () => {
    const r = parseLine('{"level":50,"time":1764238323000,"name":"api","msg":"Délai dépassé"}');
    expect(r.format).toBe('json');
    expect(r.level).toBe('error');
    expect(r.source).toBe('api');
    expect(r.msg).toBe('Délai dépassé');
  });

  it('enveloppe Docker json-file', () => {
    const r = parseLine('{"log":"2026-11-27T10:12:03Z WARN cache plein\\n","stream":"stderr","time":"2026-11-27T10:12:03.5Z"}');
    expect(r.level).toBe('warn');
    expect(r.msg).toBe('cache plein');
  });

  it('logfmt', () => {
    const r = parseLine('time=2026-11-27T10:12:03Z level=warn msg="disque plein" component=storage');
    expect(r.format).toBe('logfmt');
    expect(r.level).toBe('warn');
    expect(r.source).toBe('storage');
  });

  it('syslog BSD avec niveau déduit', () => {
    const r = parseLine('Nov 27 10:12:03 srv-01 sshd[4242]: Failed password for root from 192.0.2.1 port 50000 ssh2');
    expect(r.format).toBe('syslog');
    expect(r.source).toBe('sshd');
    expect(r.level).toBe('error');
    expect(r.levelGuess).toBe(true);
  });

  it('accès Nginx combined', () => {
    const r = parseLine('192.0.2.7 - - [27/Nov/2026:10:12:03 +0100] "GET /admin HTTP/1.1" 404 512 "-" "curl/8.5.0"');
    expect(r.format).toBe('access');
    expect(r.level).toBe('warn');
    expect(r.msg).toBe('GET /admin → 404');
  });
});

describe('parseAll', () => {
  it('rattache les traces de pile à l’entrée précédente', () => {
    const res = parseAll([
      '2026-11-27 10:12:03 ERROR boom',
      'java.net.ConnectException: Connection refused',
      '\tat com.demo.Pool.acquire(Pool.java:118)',
      '2026-11-27 10:12:04 INFO ok',
    ].join('\n'));
    expect(res.entries).toHaveLength(2);
    expect(res.entries[0].extra).toHaveLength(2);
    expect(res.entries[1].n).toBe(4);
  });

  it('lit les journaux IIS (W3C)', () => {
    const res = parseAll([
      '#Software: Microsoft Internet Information Services 10.0',
      '#Fields: date time s-ip cs-method cs-uri-stem cs-uri-query s-port c-ip sc-status time-taken',
      '2026-11-27 10:12:03 10.0.0.1 GET /index.html - 443 192.0.2.9 500 15',
    ].join('\n'));
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].level).toBe('error');
    expect(res.entries[0].source).toBe('192.0.2.9');
  });

  it('analyse tous les exemples sans erreur', () => {
    for (const kind of ['text', 'json', 'syslog', 'access'] as const) {
      const res = parseAll(makeSample(kind).text);
      expect(res.entries.length).toBeGreaterThan(400);
      expect(res.tMax).toBeGreaterThan(res.tMin);
    }
  });
});

describe('Windows', () => {
  it('reconnaît un export CSV de l’Observateur d’événements', () => {
    const w = tryWindowsText(makeSample('windows').text, 1000);
    expect(w).not.toBeNull();
    expect(w!.kind).toBe('Export CSV Windows');
    expect(w!.records.length).toBe(420);
  });
});

describe('vue filtrée', () => {
  const res = parseAll(makeSample('text').text);
  const base = { query: '', regex: false, levels: ALL_LEVELS(), source: '', range: null, group: false, newest: false };

  it('filtre par texte et par niveau', () => {
    const v = computeView(res.entries, res.tMin, res.tMax, { ...base, query: 'postgres' });
    expect(v.filtered.length).toBeGreaterThan(0);
    expect(v.filtered.every((e) => /postgres/i.test(e.raw))).toBe(true);
    const lv = { ...ALL_LEVELS(), info: false };
    const v2 = computeView(res.entries, res.tMin, res.tMax, { ...base, levels: lv });
    expect(v2.filtered.some((e) => e.lv === 'info')).toBe(false);
  });

  it('signale une regex invalide sans planter', () => {
    const v = computeView(res.entries, res.tMin, res.tMax, { ...base, query: '(', regex: true });
    expect(v.err).toBeTruthy();
  });

  it('regroupe les messages qui ne diffèrent que par des nombres', () => {
    const a = parseAll('2026-11-27 10:00:00 INFO Cache rafraîchi (12 clés)\n2026-11-27 10:00:01 INFO Cache rafraîchi (40 clés)').entries;
    expect(groupKey(a[0])).toBe(groupKey(a[1]));
  });
});

describe('highlight', () => {
  it('découpe le texte autour des correspondances', () => {
    expect(highlight('abc abc', /b/gi).filter((s) => s.hit)).toHaveLength(2);
  });
});
