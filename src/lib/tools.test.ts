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
