// Rapport de diagnostic en Markdown, à coller dans un ticket ou un message.

import { fmtDuration, fmtFull, fmtNum, fmtSize, type Lang } from './format';
import type { Issue } from './diagnose';
import type { Incident } from './incidents';
import type { LoadedData } from './load';
import { LEVELS, type LogEntry } from './types';
import type { Dict } from '../i18n/en';

export function buildReport(data: LoadedData, issues: Issue[], incidents: Incident[], pinned: { entry: LogEntry; note: string }[], lang: Lang, t: Dict): string {
  const R = t.report;
  const total = data.entries.length;
  const out: string[] = ['# ' + R.title(data.fileName), ''];
  out.push('- ' + R.entries + ' : ' + t.viewer.entries(fmtNum(total), total) + ' (' + fmtSize(data.fileSize) + ')');
  if (data.tMax > data.tMin) out.push('- ' + R.period + ' : ' + fmtFull(data.tMin) + ' → ' + fmtFull(data.tMax) + ' (' + fmtDuration(data.tMax - data.tMin) + ')');
  const lv = LEVELS.filter((l) => (data.lvTotals[l] || 0) > 0).map((l) => t.levels[l] + ' ' + fmtNum(data.lvTotals[l] || 0));
  out.push('- ' + R.levels + ' : ' + lv.join(' · '), '');

  if (pinned.length) {
    out.push('## ' + R.pinned + ' (' + pinned.length + ')', '');
    for (const p of pinned) {
      out.push('- **' + R.line(p.entry.n) + (p.entry.time !== null ? ' — ' + fmtFull(p.entry.time) : '') + '** `' + (p.entry.full || p.entry.msg).replace(/\s+/g, ' ').replace(/`/g, "'").slice(0, 300) + '`');
      if (p.note.trim()) out.push('  - ' + p.note.trim().replace(/\s*\n\s*/g, ' '));
    }
    out.push('');
  }

  if (incidents.length) {
    out.push('## ' + R.incidents + ' (' + incidents.length + ')', '');
    for (const inc of incidents) {
      out.push('- **' + fmtFull(inc.start) + ' → ' + fmtFull(inc.end) + '** — ' + t.diag.incident(fmtNum(inc.count), fmtDuration(Math.max(1000, inc.end - inc.start))));
      for (const m of inc.messages) out.push('  - ' + fmtNum(m.count) + ' × `' + m.text.replace(/\s+/g, ' ').replace(/`/g, "'") + '`');
    }
    out.push('');
  }

  out.push('## ' + t.diag.overviewTitle + ' (' + issues.length + ')', '');
  if (!issues.length) out.push(t.diag.none, '');
  issues.forEach((is, i) => {
    const r = is.rule;
    out.push('### ' + (i + 1) + '. ' + r.title[lang], '');
    out.push('- ' + R.severity + ' : ' + t.diag.severity[r.severity] + ' · ' + t.diag.platforms[r.platform]);
    out.push('- ' + t.diag.occurrences(fmtNum(is.count), is.count) + (is.first !== null && is.last !== null ? ' — ' + fmtFull(is.first) + ' → ' + fmtFull(is.last) : ''));
    out.push('- ' + R.example(is.sample.n) + ' : `' + is.sample.msg.replace(/\s+/g, ' ').replace(/`/g, "'").slice(0, 240) + '`', '');
    out.push('**' + t.diag.why + '** — ' + r.why[lang], '');
    out.push('**' + t.diag.steps + '**', '');
    r.steps[lang].forEach((s, k) => out.push((k + 1) + '. ' + s));
    out.push('');
  });
  out.push('---', R.footer);
  return out.join('\n') + '\n';
}
