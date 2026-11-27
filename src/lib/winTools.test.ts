// Analyses propres aux journaux Windows : résumé de sécurité, arbre des processus, sessions Bureau à distance,
// messages des journaux Système et Application. Les événements sont fabriqués (noms de champs documentés par
// Microsoft), sauf le résumé de sécurité, vérifié aussi sur un vrai fichier .evtx.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildResult } from './parse';
import { buildProcessTree, flattenTree } from './processes';
import { collectKeys, matchQuery, parseQuery, quote } from './query';
import { buildRdpSessions } from './sessions';
import type { LogEntry, ParsedLine } from './types';
import { parseEvtx } from './windows';
import { winEventLabel, winMessage } from './winEvents';
import { hasSecurity, summarizeSecurity } from './winSecurity';

const SEC = 'Microsoft-Windows-Security-Auditing';
let clock = Date.parse('2026-11-27T08:00:00Z');
/** Événement Windows fabriqué ; chaque événement suit le précédent d'une seconde, sauf heure donnée. */
function ev(id: string, provider: string, data: Record<string, string>, at?: string): ParsedLine {
  clock = at ? Date.parse(at) : clock + 1000;
  return { format: 'windows', time: clock, level: 'info', levelGuess: false, msg: 'Event ' + id, source: provider, fields: null, raw: '<Event/>', win: { id, provider, data, system: { Computer: 'SRV01' } } };
}
const entries = (recs: ParsedLine[]): LogEntry[] => buildResult(recs, false).entries;

describe('résumé de sécurité', () => {
  const E = entries([
    ev('4625', SEC, { TargetUserName: 'alice', IpAddress: '203.0.113.9', Status: '0xC000006D', SubStatus: '0xC000006A', LogonType: '3' }),
    ev('4625', SEC, { TargetUserName: 'alice', IpAddress: '203.0.113.9', Status: '0xC000006D', SubStatus: '0xC000006A', LogonType: '3' }),
    ev('4625', SEC, { TargetUserName: 'bob', IpAddress: '-', WorkstationName: 'PC-7', Status: '0xC000006D', SubStatus: '0xC0000064', LogonType: '2' }),
    ev('4771', SEC, { TargetUserName: 'alice', IpAddress: '::ffff:203.0.113.9', Status: '0x18' }),
    ev('4776', SEC, { TargetUserName: 'carol', Workstation: 'PC-9', Status: '0x0' }),
    ev('4776', SEC, { TargetUserName: 'carol', Workstation: 'PC-9', Status: '0xC000006A' }),
    ev('4740', SEC, { TargetUserName: 'alice', TargetDomainName: 'PC-7', SubjectUserName: 'DC01$' }),
    ev('4720', SEC, { TargetUserName: 'svc-backup', SubjectUserName: 'admin' }),
    ev('4732', SEC, { TargetUserName: 'Administrators', MemberName: '-', MemberSid: 'S-1-5-21-1-2-3-1105', SubjectUserName: 'admin' }),
    ev('7045', 'Service Control Manager', { ServiceName: 'UpdaterSvc', ImagePath: 'C:\\Temp\\u.exe', AccountName: 'LocalSystem' }),
    ev('4698', SEC, { TaskName: '\\Updater', SubjectUserName: 'admin' }),
    ev('1102', 'Microsoft-Windows-Eventlog', { SubjectUserName: 'admin' }),
    ev('4719', SEC, { SubjectUserName: 'admin', AuditPolicyChanges: '%%8448' }),
    ev('4624', SEC, { TargetUserName: 'alice', LogonType: '3' }),
    ev('7045', 'Some Other Provider', { ServiceName: 'x' }),
  ]);
  const s = summarizeSecurity(E);

  it('compte les échecs par compte, par origine et par motif', () => {
    // La validation NTLM réussie (4776, état 0x0) n'est pas un échec
    expect(s.failures.total).toBe(5);
    expect(s.failures.ids).toEqual(['4625', '4771', '4776']);
    expect(s.failures.byUser).toEqual([{ value: 'alice', count: 3 }, { value: 'bob', count: 1 }, { value: 'carol', count: 1 }]);
    // L'adresse IPv4 notée en IPv6 est regroupée avec sa forme courte ; sans adresse, le poste sert d'origine
    expect(s.failures.byIp).toEqual([{ value: '203.0.113.9', count: 3 }, { value: 'PC-7', count: 1 }, { value: 'PC-9', count: 1 }]);
    expect(s.failures.byReason[0]).toEqual({ code: '0xC000006A', eventId: '4625', count: 2 });
    expect(s.failures.first).toBeLessThan(s.failures.last!);
  });

  it('range les autres événements sensibles par rubrique', () => {
    expect(s.sections.map((x) => [x.id, x.total])).toEqual([['lockouts', 1], ['cleared', 1], ['policy', 1], ['installs', 2], ['accounts', 1], ['groups', 1]]);
    const by = Object.fromEntries(s.sections.map((x) => [x.id, x.items[0]]));
    expect(by.lockouts).toMatchObject({ target: 'alice', detail: 'PC-7' });
    expect(by.groups).toMatchObject({ target: 'Administrators', actor: 'admin', detail: 'S-1-5-21-1-2-3-1105' });
    expect(by.installs).toMatchObject({ target: 'UpdaterSvc', detail: 'C:\\Temp\\u.exe' });
    expect(by.cleared).toMatchObject({ target: 'Security', actor: 'admin' });
    expect(s.sections.find((x) => x.id === 'installs')!.ids.sort()).toEqual(['4698', '7045']);
  });

  it('les lignes du résumé se retrouvent par la recherche', () => {
    const q = parseQuery('TargetUserName:=' + quote('alice'), collectKeys(E));
    expect(E.filter((e) => matchQuery(q, e, 'en')).length).toBe(5);
  });

  it('ne trouve rien dans un journal sans événement sensible', () => {
    expect(hasSecurity(summarizeSecurity(entries([ev('4624', SEC, { TargetUserName: 'alice' })])))).toBe(false);
    expect(hasSecurity(s)).toBe(true);
  });

  it('résume un vrai journal de sécurité (.evtx)', async () => {
    const buf = readFileSync(new URL('./fixtures/security.evtx', import.meta.url));
    const real = entries((await parseEvtx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, 5000)).records);
    const sum = summarizeSecurity(real);
    const n4625 = real.filter((e) => e.win?.id === '4625').length;
    expect(n4625).toBeGreaterThan(0);
    expect(sum.failures.total).toBeGreaterThanOrEqual(n4625);
    expect(sum.failures.byUser.length).toBeGreaterThan(0);
    expect(sum.failures.byReason.length).toBeGreaterThan(0);
  });
});

describe('arbre des processus', () => {
  const recs = [
    ev('4688', SEC, { NewProcessId: '0x1f4', NewProcessName: 'C:\\Windows\\System32\\cmd.exe', ProcessId: '0x64', ParentProcessName: 'C:\\Windows\\explorer.exe', CommandLine: 'cmd.exe /c build.bat', SubjectUserName: 'alice', TargetUserName: '-' }),
    ev('4688', SEC, { NewProcessId: '0x2bc', NewProcessName: 'C:\\Windows\\System32\\whoami.exe', ProcessId: '0x1f4', CommandLine: 'whoami /all', SubjectUserName: 'alice' }),
    ev('4689', SEC, { ProcessId: '0x2bc', ProcessName: 'C:\\Windows\\System32\\whoami.exe', Status: '0x0' }),
    ev('4688', SEC, { NewProcessId: '0x320', NewProcessName: 'C:\\Tools\\node.exe', ProcessId: '0x1f4', CommandLine: 'node build.js', SubjectUserName: 'alice' }),
    ev('4689', SEC, { ProcessId: '0x1f4', ProcessName: 'C:\\Windows\\System32\\cmd.exe', Status: '0x1' }),
    // L'identifiant 0x1f4 est réutilisé par un autre processus : il ne doit pas hériter des enfants du premier
    ev('4688', SEC, { NewProcessId: '0x1f4', NewProcessName: 'C:\\Windows\\System32\\notepad.exe', ProcessId: '0x64', SubjectUserName: 'bob' }),
    ev('4688', SEC, { NewProcessId: '0x384', NewProcessName: 'C:\\Windows\\System32\\calc.exe', ProcessId: '0x1f4', SubjectUserName: 'bob' }),
    ev('1', 'Microsoft-Windows-Sysmon', { ProcessId: '5000', Image: 'C:\\Windows\\System32\\powershell.exe', CommandLine: 'powershell -enc AAAA', User: 'CORP\\carol', ParentProcessId: '7000', ParentImage: 'C:\\Windows\\System32\\winword.exe' }),
    ev('1', 'Microsoft-Windows-Sysmon', { ProcessId: '5100', Image: 'C:\\Windows\\System32\\net.exe', CommandLine: 'net user', User: 'CORP\\carol', ParentProcessId: '5000' }),
    ev('5', 'Microsoft-Windows-Sysmon', { ProcessId: '5100', Image: 'C:\\Windows\\System32\\net.exe' }),
  ];
  const E = entries(recs);
  const tree = buildProcessTree(E);

  it('relie chaque processus à son parent, même quand un identifiant est réutilisé', () => {
    expect(tree.total).toBe(7);
    expect(tree.roots.map((p) => p.name)).toEqual(['cmd.exe', 'notepad.exe', 'powershell.exe']);
    const [cmd, notepad, ps] = tree.roots;
    expect(cmd.children.map((p) => p.name)).toEqual(['whoami.exe', 'node.exe']);
    expect(cmd).toMatchObject({ pid: 500, user: 'alice', cmd: 'cmd.exe /c build.bat', parentImage: 'C:\\Windows\\explorer.exe', exit: '0x1' });
    expect(cmd.end! - cmd.start!).toBe(4000);
    expect(cmd.children[0].end).not.toBeNull();
    expect(cmd.children[1].end).toBeNull();
    expect(notepad.children.map((p) => p.name)).toEqual(['calc.exe']);
    expect(ps).toMatchObject({ user: 'CORP\\carol', parentImage: 'C:\\Windows\\System32\\winword.exe' });
    expect(ps.children[0]).toMatchObject({ name: 'net.exe', pid: 5100 });
    expect(ps.children[0].end).not.toBeNull();
  });

  it('donne le même arbre pour un export du plus récent au plus ancien', () => {
    const rev = buildProcessTree(entries([...recs].reverse()));
    expect(rev.roots.map((p) => [p.name, p.children.map((c) => c.name)])).toEqual(tree.roots.map((p) => [p.name, p.children.map((c) => c.name)]));
  });

  it('aplatit l’arbre selon les branches dépliées et le filtre', () => {
    expect(flattenTree(tree, () => false).rows.map((r) => r.proc.name)).toEqual(['cmd.exe', 'notepad.exe', 'powershell.exe']);
    const all = flattenTree(tree, () => true).rows;
    expect(all.map((r) => [r.proc.name, r.depth])).toEqual([['cmd.exe', 0], ['whoami.exe', 1], ['node.exe', 1], ['notepad.exe', 0], ['calc.exe', 1], ['powershell.exe', 0], ['net.exe', 1]]);
    expect(all[0].below).toBe(2);
    // Le filtre garde la branche du processus trouvé, parents compris
    expect(flattenTree(tree, () => false, 'net user').rows.map((r) => r.proc.name)).toEqual(['powershell.exe', 'net.exe']);
    expect(flattenTree(tree, () => true, '', 3)).toMatchObject({ more: 4 });
  });
});

describe('sessions Bureau à distance', () => {
  const LSM = 'Microsoft-Windows-TerminalServices-LocalSessionManager';
  it('relie ouverture, déconnexion, reconnexion et fermeture', () => {
    const s = buildRdpSessions(entries([
      ev('21', LSM, { User: 'CORP\\alice', SessionID: '2', Address: '198.51.100.4' }, '2026-11-27T09:00:00Z'),
      ev('24', LSM, { User: 'CORP\\alice', SessionID: '2', Address: '198.51.100.4' }, '2026-11-27T09:30:00Z'),
      ev('25', LSM, { User: 'CORP\\alice', SessionID: '2', Address: '198.51.100.77' }, '2026-11-27T10:00:00Z'),
      ev('21', LSM, { User: 'CORP\\bob', SessionID: '3', Address: 'LOCAL' }, '2026-11-27T10:05:00Z'),
      ev('23', LSM, { User: 'CORP\\alice', SessionID: '2' }, '2026-11-27T11:00:00Z'),
      ev('21', LSM, { User: 'CORP\\carol', SessionID: '2', Address: '198.51.100.9' }, '2026-11-27T12:00:00Z'),
      ev('24', LSM, { User: 'CORP\\carol', SessionID: '2', Address: '198.51.100.9' }, '2026-11-27T12:10:00Z'),
    ]));
    expect(s.map((x) => [x.user, x.state, x.remote, x.reconnects])).toEqual([['CORP\\alice', 'closed', true, 1], ['CORP\\bob', 'open', false, 0], ['CORP\\carol', 'disconnected', true, 0]]);
    expect(s[0]).toMatchObject({ address: '198.51.100.77', start: Date.parse('2026-11-27T09:00:00Z'), end: Date.parse('2026-11-27T11:00:00Z') });
    expect(s[2].end).toBe(Date.parse('2026-11-27T12:10:00Z'));
  });

  it('liste les authentifications seules quand le journal des sessions manque', () => {
    const s = buildRdpSessions(entries([ev('1149', 'Microsoft-Windows-TerminalServices-RemoteConnectionManager', { Param1: 'alice', Param2: 'CORP', Param3: '198.51.100.4' })]));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ user: 'CORP\\alice', address: '198.51.100.4', state: 'auth' });
  });
});

describe('journaux Système et Application', () => {
  const msg = (id: string, provider: string, data: Record<string, string>, lang: 'en' | 'fr' = 'en') => winMessage({ id, provider, data, system: {} }, lang);
  it('rédige les événements courants', () => {
    expect(msg('1074', 'User32', { param1: 'C:\\Windows\\system32\\winlogon.exe', param2: 'SRV01', param3: 'No title for this reason could be found', param5: 'restart', param7: 'CORP\\admin' }))
      .toBe('C:\\Windows\\system32\\winlogon.exe initiated the restart of SRV01 on behalf of CORP\\admin. Reason: No title for this reason could be found');
    expect(msg('19', 'Microsoft-Windows-WindowsUpdateClient', { updateTitle: '2026-11 Cumulative Update (KB5099999)' }, 'fr')).toBe('Mise à jour installée : 2026-11 Cumulative Update (KB5099999)');
    expect(msg('20', 'Microsoft-Windows-WindowsUpdateClient', { updateTitle: 'KB5099999', errorCode: '0x80070005' })).toBe('Update failed to install (error 0x80070005): KB5099999');
    expect(msg('1033', 'MsiInstaller', { Data0: '7-Zip', Data1: '24.08', Data2: '1033', Data3: '0', Data4: 'Igor Pavlov' })).toBe('Windows Installer installed 7-Zip, version 24.08 (status 0).');
    expect(msg('11707', 'MsiInstaller', { Data0: 'Product: 7-Zip -- Installation completed successfully.' })).toBe('Product: 7-Zip -- Installation completed successfully.');
    expect(msg('1001', 'Microsoft-Windows-WER-SystemErrorReporting', { param1: '0x0000009f', param2: 'C:\\Windows\\MEMORY.DMP' })).toContain('rebooted from a bugcheck: 0x0000009f');
    expect(msg('104', 'Microsoft-Windows-Eventlog', { Channel: 'System', SubjectUserName: 'admin' }, 'fr')).toBe('Le journal System a été effacé par admin.');
  });

  it('retombe sur le libellé et les champs quand un champ du gabarit manque', () => {
    expect(msg('1074', 'User32', { param1: 'winlogon.exe' })).toBe('Event 1074 · Shutdown or restart requested — param1=winlogon.exe');
  });

  it('nomme les événements sans gabarit, dans les deux langues', () => {
    expect(winEventLabel('1511', 'Microsoft-Windows-User Profiles Service', 'fr')).toBe('Profil temporaire utilisé (profil introuvable)');
    expect(winEventLabel('4227', 'Tcpip', 'en')).toBe('TCP ports exhausted (outgoing connections fail)');
    expect(winEventLabel('98', 'Microsoft-Windows-Ntfs', 'en')).toBe('Volume health status');
    expect(winEventLabel('55', 'Ntfs', 'en')).toBe('File system corruption');
    // Le même numéro chez un autre fournisseur garde son sens d'origine
    expect(winEventLabel('1001', 'Windows Error Reporting', 'en')).toBe('Windows Error Reporting');
    expect(winEventLabel('6005', 'EventLog', 'en')).toBe('Event log service started');
  });
});
