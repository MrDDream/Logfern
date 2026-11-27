// Sessions utilisateur Windows : chaque ouverture de session (4624) est reliée à sa fermeture
// (4634 ou 4647) par son identifiant d'ouverture de session (LogonId).

import type { LogEntry } from './types';

export interface Session {
  logonId: string;
  user: string;
  domain: string;
  /** Type d'ouverture de session (2 interactive, 3 réseau, 10 Bureau à distance…). */
  type: string;
  ip: string;
  workstation: string;
  start: number | null;
  /** null : la fermeture n'est pas dans le fichier (session encore ouverte, ou journal tronqué). */
  end: number | null;
  /** Entrée d'ouverture, pour l'afficher. */
  entry: LogEntry;
  /** Vrai pour une personne ; faux pour un service, un compte d'ordinateur ou un compte système. */
  human: boolean;
}

const isSecurity = (e: LogEntry) => !!e.win && /security-auditing/i.test(e.win.provider);
const SYSTEM_USERS = /^(SYSTEM|LOCAL SERVICE|NETWORK SERVICE|SERVICE LOCAL|SERVICE RÉSEAU|ANONYMOUS LOGON|DWM-\d+|UMFD-\d+|DefaultAppPool|IUSR)$/i;

export function buildSessions(entries: LogEntry[]): Session[] {
  const out: Session[] = [];
  // Session ouverte la plus récente pour chaque LogonId (un identifiant peut resservir après un redémarrage)
  const open = new Map<string, Session>();
  for (const e of entries) {
    if (!isSecurity(e)) continue;
    const d = e.win!.data;
    const id = d.TargetLogonId;
    if (!id) continue;
    if (e.win!.id === '4624') {
      const user = d.TargetUserName || '';
      const type = d.LogonType || '';
      const ip = d.IpAddress && d.IpAddress !== '-' ? d.IpAddress : '';
      const s: Session = {
        logonId: id, user, domain: d.TargetDomainName || '', type, ip, workstation: d.WorkstationName && d.WorkstationName !== '-' ? d.WorkstationName : '',
        start: e.time, end: null, entry: e,
        human: type !== '5' && type !== '0' && type !== '4' && !user.endsWith('$') && !SYSTEM_USERS.test(user),
      };
      out.push(s);
      open.set(id, s);
    } else if (e.win!.id === '4634' || e.win!.id === '4647') {
      const s = open.get(id);
      if (s && s.end === null) { s.end = e.time; open.delete(id); }
    }
  }
  return out;
}
