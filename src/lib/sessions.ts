// Sessions utilisateur Windows : chaque ouverture de session (4624) est reliée à sa fermeture
// (4634 ou 4647) par son identifiant d'ouverture de session (LogonId).

import { chronological } from './processes';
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

// ---------- Sessions Bureau à distance ----------

export interface RdpSession {
  /** Compte, tel que journalisé (« DOMAINE\utilisateur »). */
  user: string;
  /** Adresse du poste client ; « LOCAL » pour la console. */
  address: string;
  sessionId: string;
  start: number | null;
  /** Fermeture de session (23), ou dernière déconnexion si la session n'a pas été fermée. */
  end: number | null;
  /** open : connectée ; disconnected : déconnectée sans fermeture ; closed : fermée ; auth : authentification seule (1149). */
  state: 'open' | 'disconnected' | 'closed' | 'auth';
  /** Nombre de reconnexions (25) pendant la session. */
  reconnects: number;
  /** Vrai si la session vient du réseau. */
  remote: boolean;
  /** Première entrée de la session, pour l'afficher. */
  entry: LogEntry;
}

const LSM = /TerminalServices-LocalSessionManager/i;
const RCM = /TerminalServices-RemoteConnectionManager/i;

/**
 * Sessions Bureau à distance, d'après le journal TerminalServices-LocalSessionManager : ouverture (21),
 * déconnexion (24), reconnexion (25), fermeture (23). Sans ce journal, les authentifications réussies du
 * journal RemoteConnectionManager (1149) sont listées seules.
 */
export function buildRdpSessions(entries: LogEntry[]): RdpSession[] {
  const lsm = chronological(entries.filter((e) => !!e.win && LSM.test(e.win.provider) && /^(21|23|24|25)$/.test(e.win.id)));
  const out: RdpSession[] = [];
  const open = new Map<string, RdpSession>();
  for (const e of lsm) {
    const d = e.win!.data;
    const user = d.User || '';
    const key = String((e.win!.system as Record<string, unknown>).Computer ?? '') + '|' + (d.SessionID || '') + '|' + user.toLowerCase();
    const address = d.Address || '';
    let s = open.get(key);
    switch (e.win!.id) {
      case '21': case '25':
        if (s && e.win!.id === '25') {
          s.state = 'open'; s.end = null; s.reconnects++;
          if (address && address !== 'LOCAL') { s.address = address; s.remote = true; }
        } else {
          s = { user, address, sessionId: d.SessionID || '', start: e.time, end: null, state: 'open', reconnects: 0, remote: !!address && address !== 'LOCAL', entry: e };
          out.push(s);
          open.set(key, s);
        }
        break;
      case '24':
        if (s) { s.state = 'disconnected'; s.end = e.time; }
        break;
      default:
        if (s) { s.state = 'closed'; s.end = e.time; open.delete(key); }
    }
  }
  if (out.length) return out;
  return chronological(entries.filter((e) => !!e.win && RCM.test(e.win.provider) && e.win.id === '1149')).map((e) => {
    const d = e.win!.data;
    return {
      user: (d.Param2 ? d.Param2 + '\\' : '') + (d.Param1 || ''), address: d.Param3 || '', sessionId: '', start: e.time, end: null,
      state: 'auth' as const, reconnects: 0, remote: true, entry: e,
    };
  });
}
