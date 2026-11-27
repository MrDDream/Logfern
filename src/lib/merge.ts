// Vue fusionnée : réunit les entrées de plusieurs fichiers en une seule frise, triée par heure,
// pour corréler par exemple une erreur d'application avec le syslog ou le journal Windows.

import { buildResult } from './parse';
import { toLoadedData, type LoadedData } from './load';
import type { LogEntry } from './types';

export function mergeData(files: LoadedData[], name: string): LoadedData {
  const all: { e: LogEntry; t: number; f: number }[] = [];
  files.forEach((d, f) => {
    // Une entrée sans heure (ligne de suite, en-tête) reste derrière la précédente de son fichier
    let last = Number.NEGATIVE_INFINITY;
    for (const e of d.entries) {
      if (e.time !== null) last = e.time;
      all.push({ e: { ...e, file: d.fileName, gk: undefined }, t: last, f });
    }
  });
  // Tri par heure ; à heure égale, ordre des fichiers puis ordre d'origine
  all.sort((a, b) => a.t - b.t || a.f - b.f || a.e.id - b.e.id);
  const res = buildResult(all.map((x) => x.e), false);
  return {
    ...toLoadedData(res, name, files.reduce((s, d) => s + d.fileSize, 0), null, { code: 'merged', files: files.length }),
    merged: true,
  };
}
