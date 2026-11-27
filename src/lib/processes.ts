// Arbre des processus d'un journal Windows : créations (4688, Sysmon 1) reliées à leur processus parent
// par identifiant de processus, et fins (4689, Sysmon 5) pour la durée.

import type { LogEntry } from './types';

export interface Proc {
  pid: number;
  /** Chemin de l'exécutable. */
  image: string;
  /** Nom court (dernier élément du chemin). */
  name: string;
  cmd: string;
  user: string;
  start: number | null;
  /** null : la fin du processus n'est pas dans le fichier. */
  end: number | null;
  /** Code de sortie, s'il est journalisé. */
  exit: string;
  /** Exécutable parent annoncé par l'événement (utile quand le parent n'est pas dans le fichier). */
  parentImage: string;
  entry: LogEntry;
  children: Proc[];
}
export interface ProcessTree { roots: Proc[]; total: number }

const SEC = /security-auditing/i;
const SYSMON = /sysmon/i;
const toPid = (v: string | undefined) => (v ? (/^0x/i.test(v) ? parseInt(v, 16) : parseInt(v, 10)) : NaN);
const val = (v: string | undefined) => (v && v !== '-' ? v : '');
export const shortName = (path: string) => path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1) || path;

type Kind = 'start' | 'end';
function kindOf(e: LogEntry): Kind | null {
  if (!e.win) return null;
  const { id, provider } = e.win;
  if (SEC.test(provider)) return id === '4688' ? 'start' : id === '4689' ? 'end' : null;
  if (SYSMON.test(provider)) return id === '1' ? 'start' : id === '5' ? 'end' : null;
  return null;
}

/** Remet des événements dans l'ordre du temps (un export peut être du plus récent au plus ancien). */
export function chronological(list: LogEntry[]): LogEntry[] {
  const timed = list.filter((e) => e.time !== null);
  const reversed = timed.length > 1 && timed[0].time! > timed[timed.length - 1].time!;
  return [...list].sort((a, b) => (a.time ?? 0) - (b.time ?? 0) || (reversed ? b.id - a.id : a.id - b.id));
}

export function buildProcessTree(entries: LogEntry[]): ProcessTree {
  const events = chronological(entries.filter((e) => kindOf(e) !== null));
  const roots: Proc[] = [];
  // Processus en cours pour chaque identifiant (un identifiant est réutilisé après la fin d'un processus)
  const live = new Map<string, Proc>();
  let total = 0;
  for (const e of events) {
    const d = e.win!.data;
    const sysmon = SYSMON.test(e.win!.provider);
    const host = String((e.win!.system as Record<string, unknown>).Computer ?? '');
    if (kindOf(e) === 'start') {
      const pid = toPid(sysmon ? d.ProcessId : d.NewProcessId);
      if (Number.isNaN(pid)) continue;
      const image = val(sysmon ? d.Image : d.NewProcessName);
      const p: Proc = {
        pid, image, name: shortName(image) || '?', cmd: val(d.CommandLine),
        user: sysmon ? val(d.User) : val(d.TargetUserName) || val(d.SubjectUserName),
        start: e.time, end: null, exit: '', parentImage: val(sysmon ? d.ParentImage : d.ParentProcessName), entry: e, children: [],
      };
      const parent = live.get(host + '|' + toPid(sysmon ? d.ParentProcessId : d.ProcessId));
      if (parent) parent.children.push(p); else roots.push(p);
      live.set(host + '|' + pid, p);
      total++;
    } else {
      const key = host + '|' + toPid(d.ProcessId);
      const p = live.get(key);
      if (p) { p.end = e.time; p.exit = sysmon ? '' : val(d.Status); live.delete(key); }
    }
  }
  return { roots, total };
}

export interface ProcRow { proc: Proc; depth: number; /** Nombre total de descendants. */ below: number }

function countBelow(p: Proc): number {
  let n = p.children.length;
  for (const c of p.children) n += countBelow(c);
  return n;
}

/**
 * Lignes à afficher : arbre aplati, branches repliées omises. Avec un filtre, seules restent les branches
 * qui contiennent un processus correspondant (nom, ligne de commande ou utilisateur), toutes dépliées.
 */
export function flattenTree(tree: ProcessTree, isOpen: (p: Proc) => boolean, filter = '', max = 400): { rows: ProcRow[]; more: number } {
  const q = filter.trim().toLowerCase();
  const hit = (p: Proc) => (p.image + ' ' + p.cmd + ' ' + p.user).toLowerCase().includes(q);
  const keep = new Set<Proc>();
  if (q) {
    const visit = (p: Proc): boolean => {
      let any = hit(p);
      for (const c of p.children) if (visit(c)) any = true;
      if (any) keep.add(p);
      return any;
    };
    tree.roots.forEach(visit);
  }
  const rows: ProcRow[] = [];
  let more = 0;
  const walk = (p: Proc, depth: number) => {
    if (q && !keep.has(p)) return;
    // Au-delà de la limite, on compte seulement ce qui reste à montrer
    if (rows.length >= max) more++; else rows.push({ proc: p, depth, below: countBelow(p) });
    if (q || isOpen(p)) for (const c of p.children) walk(c, depth + 1);
  };
  tree.roots.forEach((r) => walk(r, 0));
  return { rows, more };
}
