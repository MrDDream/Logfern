import { describe, expect, it } from 'vitest';
import { findIncidents, isIdLike, newInPeriod, rareMessages } from './incidents';
import { parseAll } from './parse';
import { makeSample } from './samples';

/** Journal d'une heure : une ligne toutes les 10 s, avec une rafale d'erreurs entre 10:30 et 10:32. */
function burstLog(): string {
  const out: string[] = [];
  const t0 = Date.UTC(2026, 10, 27, 10, 0, 0);
  const ts = (ms: number) => new Date(ms).toISOString();
  for (let i = 0; i < 360; i++) out.push(ts(t0 + i * 10000) + ' INFO [api] request ' + i + ' handled');
  for (let i = 0; i < 40; i++) out.push(ts(t0 + 30 * 60000 + i * 3000) + ' ERROR [db] connection refused to postgres (attempt ' + i + ')');
  for (let i = 0; i < 6; i++) out.push(ts(t0 + 30 * 60000 + i * 9000) + ' ERROR [pay] payment gateway timeout');
  out.push(ts(t0 + 5 * 60000) + ' ERROR [cron] nightly job failed');
  out.push(ts(t0 + 50 * 60000) + ' WARN [disk] volume /data is 91% full');
  return out.sort().join('\n');
}

describe('incidents', () => {
  const res = parseAll(burstLog());

  it('repère la rafale d’erreurs et la résume', () => {
    const inc = findIncidents(res.entries, res.tMin, res.tMax);
    expect(inc).toHaveLength(1);
    expect(new Date(inc[0].start).toISOString()).toBe('2026-11-27T10:30:00.000Z');
    expect(inc[0].end - inc[0].start).toBeLessThan(3 * 60000);
    expect(inc[0].count).toBe(46);
    expect(inc[0].messages[0]).toMatchObject({ count: 40 });
    expect(inc[0].messages[0].text).toMatch(/connection refused to postgres/);
    expect(inc[0].sources.map((s) => s.name)).toEqual(['db', 'pay']);
  });

  it('ne signale rien quand les erreurs sont régulières ou rares', () => {
    const steady = Array.from({ length: 200 }, (_, i) => new Date(Date.UTC(2026, 10, 27, 10, 0, i * 10)).toISOString() + (i % 4 === 0 ? ' ERROR x failed' : ' INFO ok')).join('\n');
    const r = parseAll(steady);
    expect(findIncidents(r.entries, r.tMin, r.tMax)).toEqual([]);
    const few = parseAll('2026-11-27T10:00:00Z ERROR a\n2026-11-27T11:00:00Z INFO b');
    expect(findIncidents(few.entries, few.tMin, few.tMax)).toEqual([]);
  });

  it('trouve la rafale de l’exemple applicatif', () => {
    const r = parseAll(makeSample('text', 'en').text);
    expect(findIncidents(r.entries, r.tMin, r.tMax).length).toBeGreaterThanOrEqual(1);
  });
});

describe('nouveautés et messages rares', () => {
  const res = parseAll(burstLog());
  const at = (h: number, m: number) => Date.UTC(2026, 10, 27, h, m, 0);

  it('liste les messages apparus pour la première fois dans la période, erreurs d’abord', () => {
    const fresh = newInPeriod(res.entries, at(10, 29), at(10, 35));
    expect(fresh.map((f) => [f.count, f.text.replace(/\d+/g, '#')])).toEqual([
      [40, 'connection refused to postgres (attempt #)'],
      [6, 'payment gateway timeout'],
    ]);
    // Rien avant la période : pas de comparaison possible
    expect(newInPeriod(res.entries, res.tMin, at(10, 35))).toEqual([]);
  });

  it('liste les alertes et erreurs vues une ou deux fois', () => {
    expect(rareMessages(res.entries).map((r) => r.text)).toEqual(['nightly job failed', 'volume /data is 91% full']);
  });
});

describe('identifiants à suivre', () => {
  it('reconnaît les identifiants, pas les valeurs ordinaires', () => {
    expect(isIdLike('request_id', 'a1b2c3')).toBe(true);
    expect(isIdLike('whatever', '3f2a9c1e-7b4d-4c2a-9e1f-0a1b2c3d4e5f')).toBe(true);
    expect(isIdLike('TargetLogonId', '0x3e7a91')).toBe(true);
    expect(isIdLike('ActivityID', '{3F2A9C1E-7B4D-4C2A-9E1F-0A1B2C3D4E5F}')).toBe(true);
    expect(isIdLike('traceId', '4bf92f3577b34da6a3ce929d0e0e4736')).toBe(true);
    expect(isIdLike('status', '500')).toBe(false);
    expect(isIdLike('pid', '4121')).toBe(false);
    expect(isIdLike('EventID', '4625')).toBe(false);
    expect(isIdLike('message', 'connection refused')).toBe(false);
    expect(isIdLike('user', 'alice')).toBe(false);
  });
});

describe('sessions utilisateur Windows', () => {
  it('relie chaque ouverture de session à sa fermeture et distingue les comptes de service', async () => {
    const { buildSessions } = await import('./sessions');
    let n = 0;
    const ev = (id: string, time: number, data: Record<string, string>) => ({
      id: n, n: ++n, raw: '', extra: [], lv: 'info' as const, level: 'info' as const, levelGuess: false, format: 'windows' as const, time, msg: '', source: 'Microsoft-Windows-Security-Auditing', fields: null,
      win: { id, provider: 'Microsoft-Windows-Security-Auditing', data, system: {} },
    });
    const t = (m: number) => Date.UTC(2026, 10, 27, 9, m, 0);
    const s = buildSessions([
      ev('4624', t(0), { TargetLogonId: '0x1a2b3c', TargetUserName: 'alice', TargetDomainName: 'CORP', LogonType: '10', IpAddress: '192.0.2.44' }),
      ev('4624', t(1), { TargetLogonId: '0x3e7', TargetUserName: 'SYSTEM', TargetDomainName: 'NT AUTHORITY', LogonType: '5', IpAddress: '-' }),
      ev('4624', t(2), { TargetLogonId: '0x4d5e6f', TargetUserName: 'SRV01$', TargetDomainName: 'CORP', LogonType: '3', IpAddress: '192.0.2.10' }),
      ev('4634', t(30), { TargetLogonId: '0x1a2b3c', TargetUserName: 'alice' }),
      ev('4624', t(40), { TargetLogonId: '0x7a8b9c', TargetUserName: 'bob', TargetDomainName: 'CORP', LogonType: '2', IpAddress: '127.0.0.1' }),
      ev('4625', t(41), { TargetLogonId: '0x0', TargetUserName: 'mallory' }),
    ]);
    expect(s.map((x) => [x.user, x.human, x.end === null ? null : (x.end - x.start!) / 60000])).toEqual([
      ['alice', true, 30], ['SYSTEM', false, null], ['SRV01$', false, null], ['bob', true, null],
    ]);
    expect(s[0]).toMatchObject({ type: '10', ip: '192.0.2.44', domain: 'CORP', logonId: '0x1a2b3c' });
  });
});
