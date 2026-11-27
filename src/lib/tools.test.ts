import { describe, expect, it } from 'vitest';
import { parseAll } from './parse';
import { collectKeys } from './query';
import { suggest } from './suggest';
import { foldStack, formatSql, prettyRaw } from './pretty';
import { toCsv, toJson } from './export';

const E = parseAll([
  '192.0.2.7 - - [27/Nov/2026:10:12:03 +0000] "GET /api/users HTTP/1.1" 200 512 "-" "curl/8.5.0"',
  '192.0.2.8 - - [27/Nov/2026:10:12:04 +0000] "POST /api/login HTTP/1.1" 500 90 "-" "Mozilla/5.0"',
  '192.0.2.8 - - [27/Nov/2026:10:12:05 +0000] "GET /health HTTP/1.1" 404 10 "-" "kube-probe/1.30"',
].join('\n')).entries;
const keys = collectKeys(E);
const sug = (text: string, caret = text.length) => suggest(text, caret, keys, E, false, (n) => String(n));

describe('suggestions de recherche', () => {
  it('propose les champs qui commencent par la saisie', () => {
    expect(sug('st').map((s) => s.label)).toEqual(['status:']);
    expect(sug('le').map((s) => s.label)).toEqual(['level:']);
    expect(sug('me')[0]).toMatchObject({ label: 'method:', value: 'method:', caret: 7 });
    expect(sug('')).toEqual([]);
  });

  it('propose les valeurs d’un champ, les plus fréquentes d’abord', () => {
    expect(sug('source:').map((s) => [s.label, s.hint])).toEqual([['source:192.0.2.8', '2'], ['source:192.0.2.7', '1']]);
    expect(sug('status:4').map((s) => s.label)).toEqual(['status:404']);
    expect(sug('level:w').map((s) => s.label)).toEqual(['level:warn']);
    expect(sug('agent:k')[0].value).toBe('agent:kube-probe/1.30 ');
    expect(sug('agent:Moz')[0].value).toBe('agent:Mozilla/5.0 ');
  });

  it('remplace seulement le jeton en cours, en gardant l’exclusion et le reste', () => {
    const s = sug('GET -sta 200', 8)[0];
    expect(s.value).toBe('GET -status: 200');
    expect(s.caret).toBe(12);
    expect(sug('postgres:54')).toEqual([]); // clé inconnue
    expect(sug('"une phrase st')).toEqual([]); // dans des guillemets
  });
});

describe('mise en forme', () => {
  it('indente JSON et XML sur une ligne', () => {
    expect(prettyRaw('{"a":1,"b":{"c":[1,2]}}')).toBe('{\n  "a": 1,\n  "b": {\n    "c": [\n      1,\n      2\n    ]\n  }\n}');
    expect(prettyRaw('<a><b>1</b><c/></a>')).toBe('<a>\n  <b>1</b>\n  <c/>\n</a>');
    expect(prettyRaw('texte simple')).toBe('texte simple');
    expect(prettyRaw('{pas du json')).toBe('{pas du json');
  });

  it('met une requête SQL sur plusieurs lignes', () => {
    expect(formatSql('Slow query (812 ms): select id, name from users u left join orders o on o.user_id = u.id where u.active = true and o.total > 10 order by name limit 20'))
      .toBe('select id, name\nFROM users u\nLEFT JOIN orders o on o.user_id = u.id\nWHERE u.active = true\n  AND o.total > 10\nORDER BY name\nLIMIT 20');
    expect(formatSql('user selected an item from the list')).toBeNull();
    expect(formatSql('all good')).toBeNull();
  });

  it('replie les suites de lignes de bibliothèques dans une trace', () => {
    const parts = foldStack([
      'java.lang.IllegalStateException: boom',
      '\tat com.acme.shop.Cart.add(Cart.java:42)',
      '\tat org.springframework.web.method.Invoke.run(Invoke.java:1)',
      '\tat org.springframework.web.servlet.Dispatch.run(Dispatch.java:2)',
      '\tat org.apache.catalina.core.Filter.run(Filter.java:3)',
      '\tat java.base/java.lang.Thread.run(Thread.java:840)',
      '\tat com.acme.shop.Main.main(Main.java:10)',
      '\tat java.base/java.lang.reflect.Method.invoke(Method.java:1)',
    ]);
    expect(parts.map((p) => (p.kind === 'fold' ? 'fold:' + p.lines.length : 'line'))).toEqual(['line', 'line', 'fold:4', 'line', 'line']);
  });
});

describe('export structuré', () => {
  it('produit un CSV sûr pour les tableurs', () => {
    const csv = toCsv(parseAll('2026-11-27T10:00:00Z ERROR [db] failed, "quoted"; retry\n2026-11-27T10:00:01Z INFO =SUM(A1:A2)').entries);
    const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines[0]).toBe('line,time,level,source,message');
    expect(lines[1]).toBe('1,2026-11-27T10:00:00.000Z,error,db,"failed, ""quoted""; retry"');
    expect(lines[2]).toBe("2,2026-11-27T10:00:01.000Z,info,,'=SUM(A1:A2)");
  });

  it('produit un JSON avec les champs structurés', () => {
    const out = JSON.parse(toJson(E));
    expect(out).toHaveLength(3);
    expect(out[1]).toMatchObject({ line: 2, level: 'error', source: '192.0.2.8', message: 'POST /api/login → 500', fields: { status: 500, method: 'POST' } });
    expect(out[0].time).toBe('2026-11-27T10:12:03.000Z');
  });
});

describe('série d’un champ et comparaison', () => {
  const t0 = Date.UTC(2026, 10, 27, 10, 0, 0);
  const line = (i: number, ms: number, msg = 'request handled') => JSON.stringify({ time: new Date(t0 + i * 60000).toISOString(), level: 'info', msg, duration_ms: ms, request_id: 1000 + i, status: 200 });
  const res = parseAll([line(0, 10), line(1, 30), line(2, 200), line(5, 50), line(5, 150), line(9, 20), line(9, 40, 'cache miss'), line(9, 60, 'cache miss')].join('\n'));
  const k = collectKeys(res.entries);

  it('ne propose que les champs qui mesurent quelque chose', async () => {
    const { numericFields } = await import('./series');
    expect(numericFields(res.entries, k)).toEqual(['duration_ms']);
    // Horodatages et niveaux numériques ne sont pas des mesures ; une durée passe avant un statut
    const caddy = parseAll(Array.from({ length: 12 }, (_, i) => JSON.stringify({ level: 30, ts: 1795781000 + i, time: 1795781000000 + i, status: [200, 404, 500][i % 3], duration: 0.01 * (i + 1), size: 100 * i })).join('\n'));
    expect(numericFields(caddy.entries, collectKeys(caddy.entries))).toEqual(['duration', 'size', 'status']);
  });

  it('agrège par tranche de temps et laisse vides les tranches sans valeur', async () => {
    const { buildSeries, niceMax } = await import('./series');
    const s = buildSeries(res.entries, 'duration_ms', res.tMin, res.tMax + 1, 10, 'avg');
    expect(s.map((p) => p.value)).toEqual([10, 30, 200, null, null, 100, null, null, null, 40]);
    expect(s[5].count).toBe(2);
    expect(buildSeries(res.entries, 'duration_ms', res.tMin, res.tMax + 1, 10, 'max')[5].value).toBe(150);
    expect(buildSeries(res.entries, 'duration_ms', res.tMin, res.tMax + 1, 10, 'count')[9].value).toBe(3);
    expect([0.3, 7, 12, 180, 2000].map(niceMax)).toEqual([0.5, 10, 20, 200, 2000]);
  });

  it('compare une période à celle qui la précède', async () => {
    const { comparePeriods } = await import('./series');
    const c = comparePeriods(res.entries, [t0 + 5 * 60000, t0 + 10 * 60000], res.tMin)!;
    expect([c.totalBefore, c.totalAfter]).toEqual([3, 5]);
    expect(c.up.map((x) => [x.text, x.before, x.after])).toEqual([['cache miss', 0, 2]]);
    expect(c.down).toEqual([]);
    // Rien avant le début du fichier : pas de comparaison
    expect(comparePeriods(res.entries, [t0, t0 + 5 * 60000], res.tMin)).toBeNull();
  });
});

describe('format de ligne personnalisé', () => {
  const text = ['api-1 | 2026-11-27 10:00:00 | ERROR | disk full code=28', 'api-2 | 2026-11-27 10:00:05 | info | ok', 'ligne libre sans format'].join('\n');

  it('extrait date, niveau, source, message et champs supplémentaires', async () => {
    const { applyFormat, compileFormat, matchRate, parseWith } = await import('./customFormat');
    const { toLoadedData } = await import('./load');
    const c = compileFormat(String.raw`^(?<source>[^|]+?) \| (?<time>[^|]+?) \| (?<level>\w+) \| (?<message>.*?)(?: code=(?<code>\d+))?$`);
    if (!('re' in c)) throw new Error('motif invalide');
    expect(parseWith(c.re, 'api-1 | 2026-11-27 10:00:00 | ERROR | disk full code=28')).toMatchObject({ level: 'error', source: 'api-1', msg: 'disk full', fields: { code: '28' } });
    const before = parseAll(text);
    expect(before.entries[0].source).toBeNull();
    const data = toLoadedData(before, 'x.log', text.length, null, null);
    expect(matchRate(c.re, data.entries)).toBeCloseTo(2 / 3);
    const after = applyFormat(data, c.re);
    expect(after.entries.map((e) => [e.lv, e.source, e.msg])).toEqual([['error', 'api-1', 'disk full'], ['info', 'api-2', 'ok'], ['none', null, 'ligne libre sans format']]);
    expect(after.entries[0].time).not.toBeNull();
    expect(after.sources.map((s) => s.value).sort()).toEqual(['api-1', 'api-2']);
  });

  it('refuse un motif invalide ou sans groupe nommé utile', async () => {
    const { compileFormat } = await import('./customFormat');
    expect(compileFormat('(')).toHaveProperty('error');
    expect(compileFormat('^(\\S+) (.*)$')).toEqual({ error: 'groups' });
    expect(compileFormat('^(?<message>.*)$')).toHaveProperty('re');
  });
});
