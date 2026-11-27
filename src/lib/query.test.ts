import { describe, expect, it } from 'vitest';
import { collectKeys, matchQuery, parseQuery, quote } from './query';
import { parseAll } from './parse';
import { computeStats } from './stats';
import { buildReport } from './report';
import { diagnoseAll } from './diagnose';
import { toLoadedData } from './load';
import { makeSample } from './samples';
import { en } from '../i18n/en';
import { fmtClock, fmtDelta, parseTimeInput, setFormatTz, toTimeInput } from './format';

const E = parseAll([
  '192.0.2.7 - - [27/Nov/2026:10:12:03 +0000] "GET /api/users HTTP/1.1" 200 512 "-" "curl/8.5.0"',
  '192.0.2.8 - - [27/Nov/2026:10:12:04 +0000] "POST /api/login HTTP/1.1" 500 90 "-" "Mozilla/5.0"',
  '192.0.2.9 - - [27/Nov/2026:10:12:05 +0000] "GET /health HTTP/1.1" 404 10 "-" "kube-probe/1.30"',
  '{"level":"warn","time":"2026-11-27T10:12:06Z","name":"api","msg":"connection refused by postgres:5432","request":{"method":"GET"}}',
].join('\n')).entries;
const keys = collectKeys(E);
const find = (q: string) => E.filter((e) => matchQuery(parseQuery(q, keys), e, 'en')).map((e) => e.id);

describe('recherche avancée', () => {
  it('exige tous les termes, gère les phrases et les exclusions', () => {
    expect(find('api')).toEqual([0, 1, 3]);
    expect(find('api GET')).toEqual([0, 3]);
    expect(find('"GET /health"')).toEqual([2]);
    expect(find('api -login')).toEqual([0, 3]);
    expect(find('-api')).toEqual([2]);
    expect(find('-"kube-probe"')).toEqual([0, 1, 3]);
  });

  it('filtre par niveau, source et champ', () => {
    expect(find('level:error')).toEqual([1]);
    expect(find('level:>=warn')).toEqual([1, 2, 3]);
    expect(find('source:192.0.2.8')).toEqual([1]);
    expect(find('-source:api')).toEqual([0, 1, 2]);
    expect(find('status:>=500')).toEqual([1]);
    expect(find('status:<400 method:GET')).toEqual([0]);
    expect(find('request.method:get')).toEqual([3]);
    expect(find('line:>=3')).toEqual([2, 3]);
  });

  it('laisse en texte les « clé:valeur » inconnus', () => {
    expect(find('postgres:5432')).toEqual([3]);
    expect(parseQuery('http://example.com', keys).terms[0].key).toBeNull();
  });

  it('surligne les termes positifs et protège les valeurs citées', () => {
    expect(parseQuery('api -login level:error', keys).highlight?.source).toBe('api');
    expect(find(quote('"GET /api/users HTTP/1.1"'))).toEqual([0]);
  });
});

describe('statistiques et rapport', () => {
  it('classe les valeurs les plus fréquentes et fournit le terme qui les isole', () => {
    const facets = computeStats(E, keys);
    const status = facets.find((f) => f.field === 'status')!;
    expect(status.rows.map((r) => r.value).sort()).toEqual(['200', '404', '500']);
    expect(find(status.rows.find((r) => r.value === '500')!.term!)).toEqual([1]);
    const src = facets.find((f) => f.id === 'source')!;
    expect(src.distinct).toBe(4);
    // « = » est une égalité stricte : 192.0.2.7 ne doit pas attraper 192.0.2.70
    expect(find('source:=192.0.2')).toEqual([]);
  });

  it('produit un rapport Markdown des problèmes', () => {
    const res = parseAll(makeSample('syslog', 'en').text);
    const data = toLoadedData(res, 'sys.log', 1000, null, null);
    const md = buildReport(data, diagnoseAll(res.entries), [], 'en', en);
    expect(md).toMatch(/^# logfern report — sys\.log/);
    expect(md).toMatch(/### 1\. /);
    expect(md).toContain('SSH login attempts failing');
    expect(md).toContain('What to check');
  });
});

describe('heures', () => {
  it('affiche en UTC ou en local et relit la saisie', () => {
    const ms = Date.UTC(2026, 10, 27, 10, 12, 3, 45);
    setFormatTz('utc');
    expect(fmtClock(ms)).toBe('10:12:03.045');
    expect(toTimeInput(ms, true)).toBe('2026-11-27 10:12:03');
    expect(parseTimeInput('2026-11-28 0:00:05', ms)).toBe(Date.UTC(2026, 10, 28, 0, 0, 5));
    expect(parseTimeInput('10h', ms)).toBeNull();
    expect(parseTimeInput('10:13', ms)).toBe(Date.UTC(2026, 10, 27, 10, 13, 0));
    expect(parseTimeInput('2026-11-28T00:00:05', ms)).toBe(Date.UTC(2026, 10, 28, 0, 0, 5));
    setFormatTz('local');
    expect(parseTimeInput(toTimeInput(ms, true), ms)).toBe(ms - 45);
  });

  it('formate les écarts', () => {
    expect(fmtDelta(120)).toBe('+120 ms');
    expect(fmtDelta(3400)).toBe('+3.4 s');
    expect(fmtDelta(125000)).toBe('+2 min 05 s');
  });
});
