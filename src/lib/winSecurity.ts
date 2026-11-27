// Résumé de sécurité d'un journal Windows : échecs de connexion par compte et par adresse, verrouillages,
// changements de comptes et de groupes, services et tâches installés, journaux effacés, stratégie d'audit.

import type { LogEntry } from './types';

export interface Tally { value: string; count: number }
export interface Reason { code: string; /** Événement d'origine : le sens du code en dépend (Kerberos ou NTSTATUS). */ eventId: string; count: number }
export interface SecItem {
  entry: LogEntry;
  /** Compte, groupe, service, tâche ou journal concerné. */
  target: string;
  /** Auteur de l'action, s'il est connu. */
  actor: string;
  /** Précision : membre ajouté, exécutable du service, poste appelant… */
  detail: string;
}
export type SecSectionId = 'lockouts' | 'accounts' | 'groups' | 'installs' | 'cleared' | 'policy';
export interface SecSection { id: SecSectionId; /** ID d'événement rencontrés, pour filtrer. */ ids: string[]; total: number; /** Les plus récents en dernier, limités à `MAX_ITEMS`. */ items: SecItem[] }
export interface SecuritySummary {
  failures: { total: number; ids: string[]; byUser: Tally[]; byIp: Tally[]; byReason: Reason[]; first: number | null; last: number | null };
  sections: SecSection[];
}

const MAX_ITEMS = 100;
const MAX_TALLY = 12;
const SEC = /security-auditing/i;
const SCM = /service control manager/i;
const LOG = /eventlog/i;

const SECTION_IDS: Record<SecSectionId, string[]> = {
  lockouts: ['4740'],
  accounts: ['4720', '4722', '4723', '4724', '4725', '4726', '4738', '4767', '4781'],
  groups: ['4728', '4729', '4732', '4733', '4756', '4757'],
  installs: ['4697', '4698', '7045'],
  cleared: ['1102', '104'],
  policy: ['4719'],
};
const ORDER: SecSectionId[] = ['lockouts', 'cleared', 'policy', 'installs', 'accounts', 'groups'];

const val = (v: string | undefined) => (v && v !== '-' ? v : '');
/** Adresse IPv4 présentée en IPv6 (« ::ffff:192.0.2.1 ») ramenée à sa forme courte. */
const ip = (v: string | undefined) => val(v).replace(/^::ffff:/i, '');
const isZero = (v: string | undefined) => !v || /^0x0+$/i.test(v);

function sectionOf(id: string, provider: string): SecSectionId | null {
  if (id === '7045') return SCM.test(provider) ? 'installs' : null;
  if (id === '104' || id === '1102') return LOG.test(provider) || (id === '1102' && SEC.test(provider)) ? 'cleared' : null;
  if (!SEC.test(provider)) return null;
  for (const s of ORDER) if (SECTION_IDS[s].includes(id)) return s;
  return null;
}

function item(e: LogEntry): SecItem {
  const d = e.win!.data;
  switch (e.win!.id) {
    case '4740': return { entry: e, target: val(d.TargetUserName), actor: '', detail: val(d.TargetDomainName) };
    case '4728': case '4729': case '4732': case '4733': case '4756': case '4757':
      return { entry: e, target: val(d.TargetUserName), actor: val(d.SubjectUserName), detail: val(d.MemberName) || val(d.MemberSid) };
    case '7045': return { entry: e, target: val(d.ServiceName), actor: val(d.AccountName), detail: val(d.ImagePath) };
    case '4697': return { entry: e, target: val(d.ServiceName), actor: val(d.SubjectUserName), detail: val(d.ServiceFileName) };
    case '4698': return { entry: e, target: val(d.TaskName), actor: val(d.SubjectUserName), detail: '' };
    case '104': return { entry: e, target: val(d.Channel), actor: val(d.SubjectUserName), detail: '' };
    case '1102': return { entry: e, target: 'Security', actor: val(d.SubjectUserName), detail: '' };
    case '4719': return { entry: e, target: '', actor: val(d.SubjectUserName), detail: val(d.AuditPolicyChanges) };
    default: return { entry: e, target: val(d.TargetUserName), actor: val(d.SubjectUserName), detail: '' };
  }
}

const top = (m: Map<string, number>): Tally[] => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MAX_TALLY).map(([value, count]) => ({ value, count }));
const bump = (m: Map<string, number>, k: string) => { if (k) m.set(k, (m.get(k) || 0) + 1); };

export function summarizeSecurity(entries: LogEntry[]): SecuritySummary {
  const users = new Map<string, number>();
  const ips = new Map<string, number>();
  const reasons = new Map<string, Reason>();
  const failIds = new Set<string>();
  let total = 0;
  let first: number | null = null;
  let last: number | null = null;
  const sections = new Map<SecSectionId, SecSection>();

  for (const e of entries) {
    if (!e.win || !e.win.id) continue;
    const { id, provider, data: d } = e.win;
    // 4776 est aussi journalisé pour les validations réussies : seul un code d'état non nul est un échec
    const failed = SEC.test(provider) && (id === '4625' || id === '4771' || (id === '4776' && !isZero(d.Status)));
    if (failed) {
      total++;
      failIds.add(id);
      if (e.time !== null) { if (first === null || e.time < first) first = e.time; if (last === null || e.time > last) last = e.time; }
      bump(users, val(d.TargetUserName));
      bump(ips, ip(d.IpAddress) || val(id === '4776' ? d.Workstation : d.WorkstationName));
      // Le sous-code d'un 4625 est plus précis que son code d'état
      const code = (id === '4625' && !isZero(d.SubStatus) ? d.SubStatus : d.Status) || '';
      if (code) {
        const k = id + '|' + code.toLowerCase();
        const r = reasons.get(k);
        if (r) r.count++; else reasons.set(k, { code, eventId: id, count: 1 });
      }
      continue;
    }
    const sid = sectionOf(id, provider);
    if (!sid) continue;
    let s = sections.get(sid);
    if (!s) { s = { id: sid, ids: [], total: 0, items: [] }; sections.set(sid, s); }
    s.total++;
    if (!s.ids.includes(id)) s.ids.push(id);
    s.items.push(item(e));
    if (s.items.length > MAX_ITEMS) s.items.shift();
  }
  return {
    failures: { total, ids: [...failIds].sort(), byUser: top(users), byIp: top(ips), byReason: [...reasons.values()].sort((a, b) => b.count - a.count).slice(0, MAX_TALLY), first, last },
    sections: ORDER.filter((s) => sections.has(s)).map((s) => sections.get(s)!),
  };
}

export const hasSecurity = (s: SecuritySummary) => s.failures.total > 0 || s.sections.length > 0;
