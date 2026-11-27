import { describe, expect, it } from 'vitest';
import { buildResult, groupKey, highlight, normLevel, parseAll, parseAllAsync, parseDate, parseLine } from './parse';
import { tryWindowsText } from './windows';
import { makeSample } from './samples';
import { computeView, ALL_LEVELS } from './view';
import { diagnose, diagnoseAll, searchableMessage } from './diagnose';
import { winMessage } from './winEvents';
import type { LogEntry } from './types';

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

  it('journald (journalctl -o json)', () => {
    const r = parseLine('{"__REALTIME_TIMESTAMP":"1764238323000000","PRIORITY":"3","_SYSTEMD_UNIT":"nginx.service","SYSLOG_IDENTIFIER":"nginx","MESSAGE":"bind() to 0.0.0.0:80 failed"}');
    expect(r.format).toBe('syslog');
    expect(r.time).toBe(1764238323000);
    expect(r.level).toBe('error');
    expect(r.source).toBe('nginx');
    expect(r.msg).toBe('bind() to 0.0.0.0:80 failed');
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
      const res = parseAll(makeSample(kind, 'en').text);
      expect(res.entries.length).toBeGreaterThan(400);
      expect(res.tMax).toBeGreaterThan(res.tMin);
    }
  });
});

describe('Windows', () => {
  it('reconnaît un export CSV de l’Observateur d’événements', () => {
    for (const lang of ['en', 'fr'] as const) {
      const w = tryWindowsText(makeSample('windows', lang).text, 1000);
      expect(w).not.toBeNull();
      expect(w!.kind).toBe('wincsv');
      expect(w!.records.length).toBe(420);
      expect(w!.records.some((r) => r.level === 'warn')).toBe(true); // échecs d'audit
    }
  });

  it('rend les messages Windows avec un gabarit traduit', () => {
    const win = { id: '7031', provider: 'Service Control Manager', data: { param1: 'Agent One', param2: '1', param3: '60000' }, system: {} };
    expect(winMessage(win, 'en')).toBe('The Agent One service terminated unexpectedly. It has done this 1 time(s). Restart in 60000 ms.');
    expect(winMessage(win, 'fr')).toContain('Le service Agent One s’est arrêté de façon inattendue');
    // Champ manquant : libellé + champs
    expect(winMessage({ ...win, data: { param1: 'X' } }, 'en')).toBe('Event 7031 · Service terminated unexpectedly — param1=X');
  });
});

describe('vue filtrée', () => {
  const res = parseAll(makeSample('text', 'fr').text);
  const base = { query: '', regex: false, levels: ALL_LEVELS(), source: '', range: null, group: false, newest: false, issue: null, lang: 'en' as const, keys: new Set<string>(), pins: null, follow: null, when: null, eventIds: null };

  it('filtre par texte et par niveau', () => {
    const v = computeView(res.entries, res.tMin, res.tMax, { ...base, query: 'postgres' });
    expect(v.filtered.length).toBeGreaterThan(0);
    expect(v.filtered.every((e) => /postgres/i.test(e.raw))).toBe(true);
    const lv = { ...ALL_LEVELS(), info: false };
    const v2 = computeView(res.entries, res.tMin, res.tMax, { ...base, levels: lv });
    expect(v2.filtered.some((e) => e.lv === 'info')).toBe(false);
  });

  it('cherche aussi dans le message Windows traduit', () => {
    const xml = '<Events><Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event"><System><Provider Name="Service Control Manager"/><EventID>7031</EventID><Level>2</Level><TimeCreated SystemTime="2026-05-21T09:32:26.718Z"/></System><EventData><Data Name="param1">Agent One</Data><Data Name="param2">1</Data><Data Name="param3">60000</Data></EventData></Event></Events>';
    const win = tryWindowsText(xml, 10);
    if (!win) return; // DOMParser absent hors navigateur : couvert par le test d'interface
    const E = buildResult(win.records, false).entries;
    const fr = computeView(E, 0, 0, { ...base, query: 'façon inattendue', lang: 'fr' });
    expect(fr.filtered).toHaveLength(1);
    expect(computeView(E, 0, 0, { ...base, query: 'façon inattendue', lang: 'en' }).filtered).toHaveLength(0);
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

describe('parseAllAsync', () => {
  it('donne le même résultat que parseAll et signale l’avancement', async () => {
    const text = makeSample('syslog', 'en').text;
    const steps: number[] = [];
    const a = await parseAllAsync(text, (p) => steps.push(p), 100);
    expect(a.entries.length).toBe(parseAll(text).entries.length);
    expect(steps.length).toBeGreaterThan(3);
    expect(steps[steps.length - 1]).toBe(1);
  });
});

describe('diagnostic', () => {
  const one = (line: string): LogEntry => parseAll(line).entries[0];

  it('reconnaît des erreurs Linux, web et applicatives courantes', () => {
    expect(diagnose(one('Nov 27 10:12:03 srv kernel: Out of memory: Killed process 1234 (java)'))[0].id).toBe('oom');
    expect(diagnose(one('Nov 27 10:12:03 srv sshd[42]: Failed password for root from 192.0.2.1 port 5000 ssh2'))[0].id).toBe('ssh-bruteforce');
    expect(diagnose(one('2026-11-27 10:00:00 ERROR write failed: No space left on device'))[0].id).toBe('disk-full');
    expect(diagnose(one('2026-11-27 10:00:00 ERROR [db] Failed to connect to postgres:5432: connection refused'))[0].id).toBe('db-conn');
    expect(diagnose(one('192.0.2.7 - - [27/Nov/2026:10:12:03 +0100] "GET /api HTTP/1.1" 502 512 "-" "curl"'))[0].id).toBe('http-5xx');
    expect(diagnose(one('2026-11-27 10:00:00 INFO all good'))).toHaveLength(0);
  });

  it('trouve les problèmes d’un fichier entier, les plus graves d’abord', () => {
    const issues = diagnoseAll(parseAll(makeSample('syslog', 'en').text).entries);
    const ids = issues.map((i) => i.rule.id);
    expect(ids).toContain('ssh-bruteforce');
    expect(ids).toContain('port-in-use');
    expect(issues[issues.length - 1].rule.severity).not.toBe('high');
  });

  it('nettoie le message avant une recherche web', () => {
    const e = one('2026-11-27 10:00:00 ERROR user bob@example.com from 192.0.2.4 failed id 123456 in /home/dorian/app');
    const q = searchableMessage(e);
    expect(q).not.toMatch(/example\.com|192\.0\.2\.4|123456|dorian/);
  });
});
