// Rapport imprimable : rendu hors de l'application (visible seulement à l'impression), puis boîte d'impression
// du navigateur, d'où l'on peut aussi enregistrer un PDF. Toujours sur fond clair, quel que soit le thème.

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePrefs } from '../prefs';
import type { Issue } from '../lib/diagnose';
import { fmtDuration, fmtFull, fmtNum, fmtSize } from '../lib/format';
import type { Incident } from '../lib/incidents';
import type { LoadedData } from '../lib/load';
import { LEVELS, type LogEntry } from '../lib/types';
import { RichText } from './Diagnosis';

interface Props {
  data: LoadedData;
  issues: Issue[];
  incidents: Incident[];
  pinned: { entry: LogEntry; note: string }[];
  onDone: () => void;
}

const N = 60;
const W = 720;
const H = 130;
const M = { left: 44, right: 6, top: 8, bottom: 20 };
const GAP = 2;

/** Frise des entrées dans le temps : erreurs, alertes et autres niveaux empilés par tranche. */
function Timeline({ data }: { data: LoadedData }) {
  const { t } = usePrefs();
  const P = t.print;
  const span = data.tMax - data.tMin;
  const buckets = useMemo(() => {
    const b = Array.from({ length: N }, () => ({ e: 0, w: 0, o: 0 }));
    if (span > 0) {
      for (const x of data.entries) {
        if (x.time === null) continue;
        const k = b[Math.min(N - 1, Math.floor(((x.time - data.tMin) / span) * N))];
        if (x.lv === 'error' || x.lv === 'fatal') k.e++; else if (x.lv === 'warn') k.w++; else k.o++;
      }
    }
    return b;
  }, [data, span]);
  if (!(span > 0)) return null;
  const max = Math.max(1, ...buckets.map((b) => b.e + b.w + b.o));
  const tot = buckets.reduce((s, b) => ({ e: s.e + b.e, w: s.w + b.w, o: s.o + b.o }), { e: 0, w: 0, o: 0 });
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const bw = plotW / N - GAP;
  const series = [['o', 'var(--print-o)', P.other], ['w', 'var(--print-w)', P.warnings], ['e', 'var(--print-e)', P.errors]] as const;
  return (
    <figure className="print-chart">
      <figcaption>
        <b>{P.timeline}</b>
        {/* Légende : chaque série est nommée, avec son total */}
        <span className="print-legend">
          {[...series].reverse().map(([k, color, label]) => <span key={k}><i style={{ background: color }} />{label} · {fmtNum(tot[k])}</span>)}
        </span>
      </figcaption>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={P.timelineAria(fmtNum(tot.e), fmtNum(tot.w), fmtNum(tot.o))}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={M.left} x2={W - M.right} y1={M.top + plotH * (1 - f)} y2={M.top + plotH * (1 - f)} stroke="var(--border)" strokeWidth={1} />
            <text x={M.left - 6} y={M.top + plotH * (1 - f) + 4} textAnchor="end" fontSize={10} fill="var(--text-2)">{fmtNum(Math.round(max * f))}</text>
          </g>
        ))}
        {buckets.map((b, i) => {
          let y = M.top + plotH;
          const x = M.left + i * (bw + GAP) + GAP / 2;
          return series.map(([k, color]) => {
            const h = (b[k] / max) * plotH;
            if (h <= 0) return null;
            y -= h;
            // Un interstice sépare les segments empilés
            return <rect key={i + k} x={x} y={y} width={bw} height={Math.max(1, h - (h > 3 ? 1.5 : 0))} rx={Math.min(2, h / 2)} fill={color} />;
          });
        })}
        <text x={M.left} y={H - 5} fontSize={10} fill="var(--text-2)">{fmtFull(data.tMin)}</text>
        <text x={W - M.right} y={H - 5} fontSize={10} textAnchor="end" fill="var(--text-2)">{fmtFull(data.tMax)}</text>
      </svg>
    </figure>
  );
}

const oneLine = (s: string, max: number) => s.replace(/\s+/g, ' ').slice(0, max);

export function PrintReport({ data, issues, incidents, pinned, onDone }: Props) {
  const { prefs, t } = usePrefs();
  const L = prefs.lang;
  const R = t.report;
  const total = data.entries.length;
  // Date du rapport, fixée à sa création
  const [now] = useState(() => Date.now());

  useEffect(() => {
    window.addEventListener('afterprint', onDone);
    // Le rapport doit être dans la page avant l'ouverture de la boîte d'impression
    const id = setTimeout(() => { if (typeof window.print === 'function') window.print(); }, 80);
    return () => { clearTimeout(id); window.removeEventListener('afterprint', onDone); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <article className="print-report" lang={L}>
      <header>
        <h1>{R.title(data.fileName)}</h1>
        <p>{t.print.generated(fmtFull(now))}</p>
      </header>
      <dl className="print-meta">
        <div><dt>{R.entries}</dt><dd>{t.viewer.entries(fmtNum(total), total)} ({fmtSize(data.fileSize)})</dd></div>
        {data.tMax > data.tMin && <div><dt>{R.period}</dt><dd>{fmtFull(data.tMin)} → {fmtFull(data.tMax)} ({fmtDuration(data.tMax - data.tMin)})</dd></div>}
        <div><dt>{R.levels}</dt><dd>{LEVELS.filter((l) => (data.lvTotals[l] || 0) > 0).map((l) => t.levels[l] + ' ' + fmtNum(data.lvTotals[l] || 0)).join(' · ')}</dd></div>
      </dl>
      <Timeline data={data} />

      {pinned.length > 0 && (
        <section>
          <h2>{R.pinned} ({pinned.length})</h2>
          {pinned.map((p) => (
            <div key={p.entry.id} className="print-item">
              <b>{R.line(p.entry.n)}{p.entry.time !== null ? ' — ' + fmtFull(p.entry.time) : ''}</b>
              <code>{oneLine(p.entry.full || p.entry.msg, 400)}</code>
              {p.note.trim() && <p>{p.note.trim()}</p>}
            </div>
          ))}
        </section>
      )}

      {incidents.length > 0 && (
        <section>
          <h2>{R.incidents} ({incidents.length})</h2>
          {incidents.map((inc) => (
            <div key={inc.start} className="print-item">
              <b>{fmtFull(inc.start)} → {fmtFull(inc.end)} — {t.diag.incident(fmtNum(inc.count), fmtDuration(Math.max(1000, inc.end - inc.start)))}</b>
              <ul>{inc.messages.map((m) => <li key={m.text}>{fmtNum(m.count)} × <code>{oneLine(m.text, 200)}</code></li>)}</ul>
            </div>
          ))}
        </section>
      )}

      <section>
        <h2>{t.diag.overviewTitle} ({issues.length})</h2>
        {!issues.length && <p>{t.diag.none}</p>}
        {issues.map((is, i) => (
          <div key={is.rule.id} className="print-item print-issue">
            <h3>{i + 1}. {is.rule.title[L]}</h3>
            <p className="print-sub">
              {R.severity} : {t.diag.severity[is.rule.severity]} · {t.diag.platforms[is.rule.platform]} · {t.diag.occurrences(fmtNum(is.count), is.count)}
              {is.first !== null && is.last !== null ? ' — ' + fmtFull(is.first) + ' → ' + fmtFull(is.last) : ''}
            </p>
            <p>{R.example(is.sample.n)} : <code>{oneLine(is.sample.msg, 240)}</code></p>
            {is.rule.why[L] && <p><b>{t.diag.why}</b> — {is.rule.why[L]}</p>}
            {is.rule.steps[L].length > 0 && <ol>{is.rule.steps[L].map((s, k) => <li key={k}><RichText text={s} /></li>)}</ol>}
          </div>
        ))}
      </section>
      <footer>{R.footer}</footer>
    </article>,
    document.body,
  );
}
