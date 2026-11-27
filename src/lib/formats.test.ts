import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseAll, parseLine, tryCloudTrail } from './parse';
import { unzip } from './zip';
import { tryCsv } from './csv';
import { tryWindowsText } from './windows';
import { makeSample } from './samples';

describe('formats supplémentaires', () => {
  it('Kubernetes CRI : ré-analyse le message du conteneur', () => {
    const r = parseLine('2026-11-27T10:12:03.123456789Z stderr F {"level":"error","msg":"db down","name":"api"}');
    expect(r.format).toBe('json');
    expect(r.level).toBe('error');
    expect(r.source).toBe('api');
    expect(r.time).toBe(Date.UTC(2026, 10, 27, 10, 12, 3, 123));
    const plain = parseLine('2026-11-27T10:12:03Z stdout F listening on :8080');
    expect(plain.msg).toBe('listening on :8080');
    expect(plain.source).toBe('stdout');
  });

  it('klog', () => {
    const r = parseLine('E1127 10:12:03.123456       1 reflector.go:138] Failed to watch *v1.Pod: connection refused');
    expect(r.level).toBe('error');
    expect(r.source).toBe('reflector.go:138');
    expect(r.msg).toMatch(/^Failed to watch/);
    expect(new Date(r.time!).getMinutes()).toBe(12);
  });

  it('logcat Android (threadtime et brief)', () => {
    const r = parseLine('11-27 10:12:03.123  1234  5678 E AndroidRuntime: FATAL EXCEPTION: main');
    expect(r.level).toBe('error');
    expect(r.source).toBe('AndroidRuntime');
    expect(r.msg).toBe('FATAL EXCEPTION: main');
    const b = parseLine('W/ActivityManager(  512): Slow operation');
    expect(b.level).toBe('warn');
    expect(b.source).toBe('ActivityManager');
  });

  it('journal d’erreurs Apache', () => {
    const r = parseLine('[Fri Nov 27 10:12:03.123456 2026] [proxy_fcgi:error] [pid 1234:tid 5] [client 192.0.2.4:5000] AH01071: Got error');
    expect(r.level).toBe('error');
    expect(r.source).toBe('proxy_fcgi');
    expect(r.msg).toBe('AH01071: Got error');
    expect(new Date(r.time!).getFullYear()).toBe(2026);
  });

  it('PostgreSQL et MySQL', () => {
    const pg = parseLine('2026-11-27 10:12:03.123 UTC [4242] FATAL:  password authentication failed for user "app"');
    expect(pg.level).toBe('fatal');
    expect(pg.source).toBe('postgres');
    expect(pg.time).toBe(Date.UTC(2026, 10, 27, 10, 12, 3, 123));
    expect(parseLine('2026-11-27 10:12:03.123 UTC [4242] DETAIL:  Role "app" does not exist.').msg).toMatch(/^DETAIL: Role/);
    const my = parseLine('2026-11-27T10:12:03.123456Z 0 [ERROR] [MY-012592] [InnoDB] Operating system error number 28');
    expect(my.level).toBe('error');
    expect(my.source).toBe('mysql.InnoDB');
  });

  it('HAProxy et Traefik', () => {
    const h = parseLine('Nov 27 10:12:03 lb haproxy[812]: 192.0.2.9:51000 [27/Nov/2026:10:12:03.120] web app/srv1 0/0/1/30/31 503 212 - - sC-- 2/2/0/0/3 0/0 "GET /api/users HTTP/1.1"');
    expect(h.format).toBe('syslog');
    expect(h.msg).toBe('GET /api/users → 503');
    expect(h.level).toBe('error');
    const t = parseLine('{"ClientHost":"192.0.2.1","RequestMethod":"POST","RequestPath":"/login","DownstreamStatus":401,"ServiceName":"auth@docker","time":"2026-11-27T10:12:03Z"}');
    expect(t.msg).toBe('POST /login → 401');
    expect(t.level).toBe('warn');
    expect(t.source).toBe('auth@docker');
  });

  it('AWS CloudTrail', () => {
    const doc = JSON.stringify({ Records: [
      { eventVersion: '1.08', eventTime: '2026-11-27T10:12:03Z', eventSource: 's3.amazonaws.com', eventName: 'GetObject', errorCode: 'AccessDenied', errorMessage: 'Access Denied' },
      { eventVersion: '1.08', eventTime: '2026-11-27T10:12:04Z', eventSource: 'iam.amazonaws.com', eventName: 'ListUsers' },
    ] });
    const r = tryCloudTrail(doc, 100)!;
    expect(r.records).toHaveLength(2);
    expect(r.records[0].msg).toBe('GetObject — AccessDenied: Access Denied');
    expect(r.records[0].level).toBe('error');
    expect(r.records[1].source).toBe('iam.amazonaws.com');
    expect(tryCloudTrail('{"level":"info"}', 10)).toBeNull();
  });

  it('ne perturbe pas les formats existants', () => {
    const res = parseAll([
      '2026-11-27 10:12:03,120 ERROR [main] c.d.db.Pool - Connexion refusée',
      '192.0.2.7 - - [27/Nov/2026:10:12:03 +0100] "GET /admin HTTP/1.1" 404 512 "-" "curl/8.5.0"',
      '2026-11-27T10:12:03+01:00 srv-01 sshd[42]: Accepted publickey for deploy',
      '[2026-11-27 10:12:03] WARN cache plein',
    ].join('\n'));
    expect(res.entries.map((e) => e.format)).toEqual(['text', 'access', 'syslog', 'text']);
    expect(res.entries[3].level).toBe('warn');
  });
});

describe('archives .zip', () => {
  /** Fabrique une archive zip minimale (un fichier compressé, un stocké, un dossier). */
  function makeZip(files: { name: string; text: string; deflate: boolean }[]): ArrayBuffer {
    const enc = new TextEncoder();
    const locals: Uint8Array[] = [];
    const centrals: Uint8Array[] = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const raw = enc.encode(f.text);
      const data = f.deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
      const local = new Uint8Array(30 + name.length + data.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, f.deflate ? 8 : 0, true);
      lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, name.length, true);
      local.set(name, 30); local.set(data, 30 + name.length);
      const central = new Uint8Array(46 + name.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, f.deflate ? 8 : 0, true);
      cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
      central.set(name, 46);
      locals.push(local); centrals.push(central); offset += local.length;
    }
    const cdSize = centrals.reduce((s, c) => s + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + cdSize + 22);
    let p = 0;
    for (const part of [...locals, ...centrals, end]) { out.set(part, p); p += part.length; }
    return out.buffer;
  }

  it('extrait les fichiers compressés et stockés, ignore les dossiers', async () => {
    const zip = makeZip([
      { name: 'logs/', text: '', deflate: false },
      { name: 'logs/app.log', text: '2026-11-27 10:00:00 ERROR boom\n'.repeat(50), deflate: true },
      { name: 'notes.txt', text: 'bonjour', deflate: false },
    ]);
    const files = await unzip(zip);
    expect(files.map((f) => f.name)).toEqual(['logs/app.log', 'notes.txt']);
    expect(new TextDecoder().decode(files[0].data)).toMatch(/^2026-11-27 10:00:00 ERROR boom\n/);
    expect(files[0].data.byteLength).toBe(31 * 50);
    expect(new TextDecoder().decode(files[1].data)).toBe('bonjour');
  });

  it('refuse un fichier qui n’est pas une archive', async () => {
    await expect(unzip(new TextEncoder().encode('pas un zip').buffer as ArrayBuffer)).rejects.toThrow();
  });
});

describe('CSV et TSV génériques', () => {
  it('lit l’en-tête et fait de chaque colonne un champ', () => {
    const csv = [
      'timestamp,level,service,message,duration_ms',
      '2026-11-27T10:00:00Z,INFO,api,"request handled, ok",12',
      '2026-11-27T10:00:01Z,ERROR,db,"connection ""refused""",3000',
      '2026-11-27T10:00:02Z,warn,api,slow response,812',
    ].join('\n');
    const r = tryCsv(csv, 100)!;
    expect(r.records).toHaveLength(3);
    expect(r.records[1]).toMatchObject({ level: 'error', source: 'db', msg: 'connection "refused"', n: 3, time: Date.UTC(2026, 10, 27, 10, 0, 1) });
    expect(r.records[1].fields).toMatchObject({ service: 'db', duration_ms: '3000' });
    expect(r.records[2].level).toBe('warn');
  });

  it('gère les tabulations, les points-virgules et l’absence de colonne message', () => {
    const tsv = 'date\thost\tstatus\tbytes\n2026-11-27 10:00:00\tweb-1\t200\t512\n2026-11-27 10:00:05\tweb-2\t500\t90';
    const r = tryCsv(tsv, 100)!;
    expect(r.records[1].source).toBe('web-2');
    expect(r.records[1].msg).toBe('status=500 · bytes=90');
    const semi = 'Date;Niveau;Libellé\n27/11/2026 10:00:00;Erreur;Disque plein\n27/11/2026 10:00:01;Information;OK';
    expect(tryCsv(semi, 100)!.records.map((x) => x.msg)).toEqual(['Disque plein', 'OK']);
  });

  it('ne prend pas du texte ordinaire ou un export Windows pour un CSV générique', () => {
    expect(tryCsv('2026-11-27 10:00:00 ERROR a, b, c\n2026-11-27 10:00:01 INFO d, e, f', 100)).toBeNull();
    expect(tryCsv('a,b,c\n1,2,3\n4,5,6', 100)).toBeNull();
    expect(tryCsv('time,level,message\njuste une ligne sans colonnes', 100)).toBeNull();
    // L'export de l'Observateur d'événements reste reconnu comme tel, avant le CSV générique
    expect(tryWindowsText(makeSample('windows', 'en').text, 1000)!.kind).toBe('wincsv');
  });
});
