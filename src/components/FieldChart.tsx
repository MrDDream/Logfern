// Graphique d'un champ numérique dans le temps : une seule série (courbe et aire), axe unique,
// repère vertical et infobulle au survol ou au clavier, et tableau des valeurs en alternative.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrefs } from '../prefs';
import { fmtAxis, fmtNum } from '../lib/format';
import { buildSeries, niceMax, numericFields, type Agg } from '../lib/series';
import type { LogEntry } from '../lib/types';

interface Props {
  entries: LogEntry[];
  keys: ReadonlySet<string>;
  /** Bornes de temps affichées (les mêmes que la frise). */
  tMin: number;
  tMax: number;
}

const N = 60;
const H = 170;
const M = { left: 46, right: 10, top: 10, bottom: 22 };
const AGGS: Agg[] = ['avg', 'p95', 'max', 'sum', 'count'];

/** Valeur lisible : entier tel quel, sinon deux décimales au plus. */
const fmtValue = (v: number) => (Math.abs(v) >= 100 || Number.isInteger(v) ? fmtNum(Math.round(v)) : fmtNum(Math.round(v * 100) / 100));
/** Graduation d'axe : notation abrégée au-delà de 10 000, pour tenir dans la marge. */
const fmtTick = (v: number) => (Math.abs(v) >= 10000 ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v) : fmtValue(v));

export function FieldChart({ entries, keys, tMin, tMax }: Props) {
  const { t } = usePrefs();
  const C = t.chart;
  const fields = useMemo(() => numericFields(entries, keys), [entries, keys]);
  const [field, setField] = useState('');
  const [agg, setAgg] = useState<Agg>('avg');
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(520);
  const box = useRef<HTMLDivElement>(null);
  const key = fields.includes(field) ? field : fields[0];

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (el.clientWidth > 0) setWidth(el.clientWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [key]);

  const points = useMemo(() => (key ? buildSeries(entries, key, tMin, tMax, N, agg) : []), [entries, key, tMin, tMax, agg]);
  if (!key) return null;

  const span = tMax - tMin;
  const plotW = Math.max(60, width - M.left - M.right);
  const plotH = H - M.top - M.bottom;
  const top = niceMax(Math.max(0, ...points.map((p) => p.value ?? 0)));
  const x = (i: number) => M.left + ((i + 0.5) / N) * plotW;
  const y = (v: number) => M.top + plotH - (v / top) * plotH;

  // Tracé par segments : une tranche sans valeur interrompt la courbe au lieu d'être reliée
  const segments: number[][] = [];
  points.forEach((p, i) => {
    if (p.value === null) return;
    const last = segments[segments.length - 1];
    if (last && last[last.length - 1] === i - 1) last.push(i); else segments.push([i]);
  });
  const line = (seg: number[]) => seg.map((i, k) => (k ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(points[i].value!).toFixed(1)).join(' ');
  const area = (seg: number[]) => line(seg) + ' L' + x(seg[seg.length - 1]).toFixed(1) + ' ' + y(0) + ' L' + x(seg[0]).toFixed(1) + ' ' + y(0) + ' Z';

  const withValue = points.map((p, i) => (p.value === null ? -1 : i)).filter((i) => i >= 0);
  /** Tranche avec valeur la plus proche de l'indice visé. */
  const nearest = (i: number) => withValue.reduce((best, k) => (Math.abs(k - i) < Math.abs(best - i) ? k : best), withValue[0]);
  const step = (d: number) => {
    if (!withValue.length) return;
    const cur = hover === null ? (d > 0 ? -1 : withValue.length) : withValue.indexOf(hover);
    setHover(withValue[Math.min(withValue.length - 1, Math.max(0, cur + d))]);
  };
  const hp = hover !== null ? points[hover] : null;
  const title = C.title(C.aggs[agg], key);

  return (
    <section className="section chart" aria-label={C.section}>
      <div className="section-head">
        <span className="lbl">{C.section}</span>
        <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{C.scope(fmtNum(entries.length))}</span>
      </div>
      <div className="chart-controls">
        <label>
          <span className="sr">{C.field}</span>
          <select className="field" value={key} onChange={(e) => { setField(e.target.value); setHover(null); }}>
            {fields.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <label>
          <span className="sr">{C.agg}</span>
          <select className="field" value={agg} onChange={(e) => { setAgg(e.target.value as Agg); setHover(null); }}>
            {AGGS.map((a) => <option key={a} value={a}>{C.aggs[a]}</option>)}
          </select>
        </label>
      </div>
      <div className="chart-box" ref={box} tabIndex={0} role="group" aria-label={title + '. ' + C.keyboard}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } else if (e.key === 'Escape' && hover !== null) { e.stopPropagation(); setHover(null); } }}
        onBlur={() => setHover(null)}>
        <svg width={width} height={H} viewBox={'0 0 ' + width + ' ' + H} role="img" aria-label={title}
          onPointerMove={(e) => {
            if (!withValue.length) return;
            const r = e.currentTarget.getBoundingClientRect();
            setHover(nearest(Math.floor(((e.clientX - r.left - M.left) / plotW) * N)));
          }}
          onPointerLeave={() => setHover(null)}>
          {/* Grille discrète : trois repères horizontaux, valeurs rondes */}
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={M.left} x2={M.left + plotW} y1={y(top * f)} y2={y(top * f)} className="chart-grid" />
              <text x={M.left - 8} y={y(top * f) + 4} textAnchor="end" className="chart-tick">{fmtTick(top * f)}</text>
            </g>
          ))}
          {[0, 0.5, 1].map((f) => (
            <text key={f} x={M.left + plotW * f} y={H - 5} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} className="chart-tick">{fmtAxis(tMin + span * f, span)}</text>
          ))}
          {segments.map((seg) => <path key={'a' + seg[0]} d={area(seg)} className="chart-area" />)}
          {segments.map((seg) => (seg.length > 1
            ? <path key={'l' + seg[0]} d={line(seg)} className="chart-line" />
            // Tranche isolée : un point, puisqu'il n'y a pas de segment à tracer
            : <circle key={'p' + seg[0]} cx={x(seg[0])} cy={y(points[seg[0]].value!)} r={2.5} className="chart-point" />))}
          {hp && hover !== null && hp.value !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH} className="chart-cross" />
              <circle cx={x(hover)} cy={y(hp.value)} r={4.5} className="chart-dot" />
            </g>
          )}
        </svg>
        {hp && hover !== null && hp.value !== null && (
          <div className="chart-tip" role="status" style={{ left: Math.min(Math.max(x(hover), 90), width - 90) }}>
            <b>{fmtValue(hp.value)}</b>
            <span>{fmtAxis(hp.t0, span)} → {fmtAxis(hp.t1, span)}</span>
            <span>{C.values(fmtNum(hp.count))}</span>
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary className="lbl">{C.table}</summary>
        <table>
          <thead><tr><th scope="col">{C.period}</th><th scope="col">{title}</th><th scope="col">{C.count}</th></tr></thead>
          <tbody>
            {withValue.map((i) => (
              <tr key={i}><td>{fmtAxis(points[i].t0, span)} → {fmtAxis(points[i].t1, span)}</td><td>{fmtValue(points[i].value!)}</td><td>{fmtNum(points[i].count)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
