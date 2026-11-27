// Histogramme empilé (autres / alertes / erreurs) : clic ou glisser pour choisir une période,
// zoom sur la période choisie, repliable. Échelle en racine carrée pour qu'un pic n'écrase pas le reste.

import { useState } from 'react';
import { fmtAxis, fmtDuration, fmtNum } from '../lib/format';
import { usePrefs } from '../prefs';
import type { Histogram as Hist } from '../lib/view';
import type { Incident } from '../lib/incidents';
import { IconChevron, IconPin } from './Icons';

/** Ligne épinglée à repérer sur la frise. */
export interface PinMark { id: number; time: number; n: number; note: string }

interface Props {
  hist: Hist;
  /** Bornes affichées (tout le fichier, ou la période zoomée). */
  tMin: number;
  tMax: number;
  rangeIdx: [number, number] | null;
  drag: { a: number; b: number } | null;
  open: boolean;
  onToggle: () => void;
  onDown: (i: number) => void;
  onEnter: (i: number) => void;
  onPick: (i: number) => void;
  /** Repères : rafales d'erreurs détectées et lignes épinglées. */
  incidents: Incident[];
  pins: PinMark[];
  onIncident: (inc: Incident) => void;
  onPin: (id: number) => void;
}

const TICKS = [0, 0.25, 0.5, 0.75, 1];

export function Histogram({ hist, tMin, tMax, rangeIdx, drag, open, onToggle, onDown, onEnter, onPick, incidents, pins, onIncident, onPin }: Props) {
  const { t } = usePrefs();
  const V = t.viewer;
  const [hover, setHover] = useState<number | null>(null);
  const span = tMax - tMin;
  const lo = drag ? Math.min(drag.a, drag.b) : null;
  const hi = drag ? Math.max(drag.a, drag.b) : null;
  const label = (i: number) => {
    const b = hist.B[i];
    return V.bucket(fmtAxis(tMin + i * hist.w, span), fmtAxis(tMin + (i + 1) * hist.w, span), fmtNum(b.e + b.w + b.o), fmtNum(b.e), fmtNum(b.w));
  };

  // Repères visibles dans les bornes affichées
  const pos = (ms: number) => Math.min(100, Math.max(0, ((ms - tMin) / span) * 100));
  const bursts = span > 0 ? incidents.filter((i) => i.end >= tMin && i.start <= tMax) : [];
  const pinned = span > 0 ? pins.filter((p) => p.time >= tMin && p.time <= tMax) : [];

  return (
    <section className={'panel histpanel' + (open ? '' : ' closed')} aria-label={V.histAria}>
      {open && (bursts.length > 0 || pinned.length > 0) && (
        <div className="hist-marks" role="group" aria-label={V.marks}>
          {bursts.map((inc) => {
            const text = V.markBurst(fmtNum(inc.count), fmtAxis(inc.start, span), fmtAxis(inc.end, span));
            return <button key={'b' + inc.start} type="button" className="hmark burst" style={{ left: pos(inc.start) + '%', width: 'max(12px, ' + (pos(inc.end) - pos(inc.start)) + '%)' }} aria-label={text} title={text} onClick={() => onIncident(inc)} />;
          })}
          {pinned.map((p) => {
            const text = V.markPin(p.n, p.note);
            return <button key={'p' + p.id} type="button" className="hmark pin" style={{ left: pos(p.time) + '%' }} aria-label={text} title={text} onClick={() => onPin(p.id)}><IconPin size={11} /></button>;
          })}
        </div>
      )}
      {open && (
        <div className="hist" title={V.histHelp} onPointerLeave={() => setHover(null)}>
          {hist.B.map((b, i) => {
            const tot = b.e + b.w + b.o;
            // Hauteur totale en racine carrée, répartie entre les niveaux au prorata
            const h = tot === 0 ? 0 : Math.max(8, Math.sqrt(tot / hist.max) * 100);
            const part = (c: number) => (c === 0 ? 0 : Math.max(3, (h * c) / tot));
            const inDrag = lo !== null && hi !== null && i >= lo && i <= hi;
            const inRange = !!rangeIdx && i >= rangeIdx[0] && i <= rangeIdx[1];
            return (
              <button key={i} type="button" className={inDrag ? 'bucket drag' : inRange ? 'bucket on' : 'bucket'} aria-label={label(i)}
                onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); onDown(i); }}
                onPointerEnter={() => { setHover(i); onEnter(i); }}
                onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                // Clic clavier (Entrée / Espace) : e.detail vaut 0 ; le clic souris passe par pointerdown/up.
                onClick={(e) => { if (e.detail === 0) onPick(i); }}>
                <span className="seg-o" style={{ height: part(b.o) + '%' }} />
                <span className="seg-w" style={{ height: part(b.w) + '%' }} />
                <span className="seg-e" style={{ height: part(b.e) + '%' }} />
              </button>
            );
          })}
        </div>
      )}
      <div className="hist-axis mono">
        <button type="button" className="mini hist-toggle" aria-expanded={open} onClick={onToggle} aria-label={open ? V.histHide : V.histShow} title={open ? V.histHide : V.histShow}>
          <span style={{ display: 'inline-flex', transform: open ? 'rotate(90deg)' : undefined }}><IconChevron size={14} /></span>
        </button>
        {!open && <span className="hist-closed">{fmtAxis(tMin, span)} → {fmtAxis(tMax, span)} · {V.over(fmtDuration(span))}</span>}
        {/* Au survol d'une tranche, son détail remplace les graduations (pas d'infobulle qui masquerait les filtres) */}
        {open && hover !== null && <span className="hist-status" role="status">{label(hover)}</span>}
        {open && hover === null && (
          <span className="hist-ticks" aria-hidden="true" title={V.over(fmtDuration(span))}>
            {TICKS.map((f) => <span key={f}>{fmtAxis(tMin + f * span, span)}</span>)}
          </span>
        )}
      </div>
    </section>
  );
}
