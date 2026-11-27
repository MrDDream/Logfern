// Histogramme empilé (autres / alertes / erreurs) : clic ou glisser pour choisir une période.

import { fmtAxis, fmtNum } from '../lib/format';
import type { Histogram as Hist } from '../lib/view';

interface Props {
  hist: Hist;
  tMin: number;
  tMax: number;
  rangeIdx: [number, number] | null;
  drag: { a: number; b: number } | null;
  range: [number, number] | null;
  onDown: (i: number) => void;
  onEnter: (i: number) => void;
  onPick: (i: number) => void;
}

const height = (n: number, max: number) => (n === 0 ? 0 : Math.max(4, Math.round((n / max) * 1000) / 10));

export function Histogram({ hist, tMin, tMax, rangeIdx, drag, range, onDown, onEnter, onPick }: Props) {
  const span = tMax - tMin;
  const lo = drag ? Math.min(drag.a, drag.b) : null;
  const hi = drag ? Math.max(drag.a, drag.b) : null;
  return (
    <section className="panel" aria-label="Répartition dans le temps" style={{ padding: '10px 14px 8px', display: 'flex', flexDirection: 'column', gap: 6, flex: 'none' }}>
      <div className="hist">
        {hist.B.map((b, i) => {
          const t0 = tMin + i * hist.w;
          const t1 = tMin + (i + 1) * hist.w;
          const tot = b.e + b.w + b.o;
          const inDrag = lo !== null && hi !== null && i >= lo && i <= hi;
          const inRange = !!rangeIdx && i >= rangeIdx[0] && i <= rangeIdx[1];
          const label = fmtAxis(t0, span) + ' → ' + fmtAxis(t1, span) + ' : ' + fmtNum(tot) + ' entrées, ' + fmtNum(b.e) + ' erreurs, ' + fmtNum(b.w) + ' alertes';
          return (
            <button key={i} type="button" className={inDrag ? 'bucket drag' : inRange ? 'bucket on' : 'bucket'} aria-label={label} title={label}
              onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); onDown(i); }}
              onPointerEnter={() => onEnter(i)}
              // Clic clavier (Entrée / Espace) : e.detail vaut 0 ; le clic souris passe par pointerdown/up.
              onClick={(e) => { if (e.detail === 0) onPick(i); }}>
              <span className="seg-o" style={{ height: height(b.o, hist.max) + '%' }} />
              <span className="seg-w" style={{ height: height(b.w, hist.max) + '%' }} />
              <span className="seg-e" style={{ height: height(b.e, hist.max) + '%' }} />
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 16px' }}>
        <span className="mono" style={{ fontSize: 11.5, color: '#8A979D' }}>{fmtAxis(tMin, span)}</span>
        <span style={{ flex: 1, textAlign: 'center', fontSize: 12, color: '#A7B3B8' }}>
          {range
            ? 'Période : ' + fmtAxis(range[0], span) + ' → ' + fmtAxis(range[1], span) + ' · cliquez de nouveau pour annuler'
            : 'Cliquez ou glissez sur l’histogramme pour choisir une période'}
        </span>
        <span className="mono" style={{ fontSize: 11.5, color: '#8A979D' }}>{fmtAxis(tMax, span)}</span>
      </div>
    </section>
  );
}
