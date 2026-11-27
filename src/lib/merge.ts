// Vue fusionnée : réunit les entrées de plusieurs fichiers en une seule frise, triée par heure,
// pour corréler par exemple une erreur d'application avec le syslog ou le journal Windows.

import { buildResult } from './parse';
import { toLoadedData, type LoadedData } from './load';
import type { Issue, Severity } from './diagnose';
import type { LogEntry } from './types';

export interface Merged {
  data: LoadedData;
  /** Pour chaque fichier, position de ses entrées dans la vue fusionnée (indexée par leur identifiant d'origine). */
  remap: Int32Array[];
}

export function mergeData(files: LoadedData[], name: string): Merged {
  const all: { e: LogEntry; t: number; f: number; o: number }[] = [];
  files.forEach((d, f) => {
    // Une entrée sans heure (ligne de suite, en-tête) reste derrière la précédente de son fichier
    let last = Number.NEGATIVE_INFINITY;
    for (const e of d.entries) {
      if (e.time !== null) last = e.time;
      all.push({ e: { ...e, file: d.fileName, gk: undefined }, t: last, f, o: e.id });
    }
  });
  // Tri par heure ; à heure égale, ordre des fichiers puis ordre d'origine
  all.sort((a, b) => a.t - b.t || a.f - b.f || a.o - b.o);
  const remap = files.map((d) => new Int32Array(d.entries.length));
  all.forEach((x, i) => { remap[x.f][x.o] = i; });
  const res = buildResult(all.map((x) => x.e), false);
  return {
    data: { ...toLoadedData(res, name, files.reduce((s, d) => s + d.fileSize, 0), null, { code: 'merged', files: files.length }), merged: true },
    remap,
  };
}

/** Diagnostic de la vue fusionnée, obtenu en réunissant ceux des fichiers (aucun recalcul). */
export function mergeIssues(perFile: Issue[][], merged: Merged): Issue[] {
  const E = merged.data.entries;
  const map = new Map<string, Issue>();
  perFile.forEach((issues, f) => {
    for (const is of issues) {
      let m = map.get(is.rule.id);
      if (!m) { m = { rule: is.rule, count: 0, first: null, last: null, ids: new Set(), sample: E[merged.remap[f][is.sample.id]] }; map.set(is.rule.id, m); }
      m.count += is.count;
      for (const id of is.ids) m.ids.add(merged.remap[f][id]);
      if (is.first !== null && (m.first === null || is.first < m.first)) m.first = is.first;
      if (is.last !== null && (m.last === null || is.last > m.last)) m.last = is.last;
    }
  });
  const sev: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  return [...map.values()].sort((a, b) => sev[a.rule.severity] - sev[b.rule.severity] || b.count - a.count);
}
