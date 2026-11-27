import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseEvtx } from './windows';
import { buildResult } from './parse';
import { diagnose } from './diagnose';
import { winMessage, winValueLabel } from './winEvents';

describe('décodeur .evtx sur un vrai fichier', () => {
  const b = readFileSync(new URL('./fixtures/security.evtx', import.meta.url));
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

  it('lit tous les événements sans erreur', async () => {
    const steps: number[] = [];
    const r = await parseEvtx(buf, 1000, (p) => steps.push(p));
    expect(r.errors).toBe(0);
    expect(r.truncated).toBe(false);
    const E = buildResult(r.records, false).entries;
    expect(E).toHaveLength(7);
    expect(E.every((e) => e.format === 'windows' && e.source === 'Microsoft-Windows-Security-Auditing')).toBe(true);
    expect(new Date(E[0].time!).toISOString()).toBe('2016-06-29T15:24:34.346Z');
    expect(E.map((e) => e.win!.id)).toEqual(expect.arrayContaining(['4625', '4776', '5152']));
    // Numéros d'enregistrement croissants, XML brut reconstitué
    expect(E.map((e) => e.n)).toEqual(E.map((e) => e.n).sort((x, y) => x - y));
    expect(E[0].raw).toMatch(/^<Event xmlns=.*<\/Event>$/);
  });

  it('extrait les données, le niveau et le diagnostic d’un échec de connexion', async () => {
    const E = buildResult((await parseEvtx(buf, 1000)).records, false).entries;
    const e = E.find((x) => x.win!.id === '4625')!;
    expect(e.lv).toBe('warn'); // mot-clé « échec de l'audit »
    expect(e.win!.data.TargetUserName).toBeTruthy();
    expect(e.win!.data.Status).toMatch(/^0x/i);
    expect(diagnose(e)[0].id).toBe('win-logon-failure');
    expect(winMessage(e.win!, 'fr')).toMatch(/Échec d’ouverture de session pour/);
  });

  it('traduit les valeurs codées et rend lisibles les événements du pare-feu', async () => {
    const E = buildResult((await parseEvtx(buf, 1000)).records, false).entries;
    const fw = E.find((x) => x.win!.id === '5152')!;
    expect(fw.win!.data.Direction).toBe('%%14592');
    expect(winValueLabel('Direction', '%%14592', 'fr')).toBe('Entrant');
    expect(fw.msg).toMatch(/^Firewall blocked a packet \(Inbound, (TCP|UDP|ICMP)\) from [\d.]+:\d+ to /);
    expect(winMessage(fw.win!, 'fr')).toMatch(/^Le pare-feu a bloqué un paquet \(Entrant, /);
    const logon = E.find((x) => x.win!.id === '4625')!;
    expect(winMessage(logon.win!, 'en')).toMatch(/logon type 10 \(Remote Desktop\), status 0xC000006D \(bad user name or password\)\.$/);
    expect(winValueLabel('Status', '0xC000006A', 'en')).toBe('wrong password');
    expect(winValueLabel('SubStatus', '0xc0000234', 'fr')).toBe('compte verrouillé');
    expect(winValueLabel('LogonType', '10', 'fr')).toBe('Bureau à distance');
    expect(winValueLabel('TargetUserName', 'alice', 'en')).toBe('');
    // Plus aucun événement de ce fichier ne retombe sur le résumé générique
    expect(E.filter((x) => /^Event \d+/.test(x.msg)).map((x) => x.win!.id)).toEqual([]);
  });

  it('traduit SID, privilèges, droits d’accès et codes Kerberos', () => {
    expect(winValueLabel('SubjectUserSid', 'S-1-5-18', 'en')).toBe('SYSTEM');
    expect(winValueLabel('TargetSid', 'S-1-5-32-544', 'fr')).toBe('Administrateurs');
    expect(winValueLabel('TargetSid', 'S-1-5-21-1004336348-1177238915-682003330-512', 'en')).toBe('Domain Admins');
    expect(winValueLabel('TargetSid', 'S-1-5-21-1004336348-1177238915-682003330-1104', 'en')).toBe('');
    expect(winValueLabel('PrivilegeList', 'SeTcbPrivilege', 'fr')).toBe('agir en tant que partie du système d’exploitation');
    expect(winValueLabel('PrivilegeList', 'SeDebugPrivilege\n\t\t\tSeBackupPrivilege', 'en')).toBe('debug programs ; back up files and directories');
    expect(winValueLabel('AccessList', '%%4416\n\t\t\t\t%%4417', 'en')).toBe('ReadData / ListDirectory, WriteData / AddFile');
    expect(winValueLabel('AccessList', '%%4416 %%999999', 'en')).toBe('');
    // Le même champ Status n'a pas le même sens pour un événement Kerberos
    expect(winValueLabel('Status', '0x18', 'en', '4771')).toBe('wrong password');
    expect(winValueLabel('Status', '0x18', 'en', '4625')).toBe('');
    expect(winValueLabel('TicketEncryptionType', '0x12', 'en')).toBe('AES256');
  });

  it('s’arrête à la limite demandée', async () => {
    const r = await parseEvtx(buf, 3);
    expect(r.records).toHaveLength(3);
    expect(r.truncated).toBe(true);
  });

  it('refuse un fichier sans en-tête evtx', async () => {
    await expect(parseEvtx(new ArrayBuffer(4096), 10)).rejects.toThrow();
  });
});
