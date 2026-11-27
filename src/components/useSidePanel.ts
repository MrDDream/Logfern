// Panneau latéral redimensionnable : à droite de la liste (largeur réglable) ou dessous (hauteur réglable).

import { useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { loadViewerPrefs, saveViewerPref } from './viewerPrefs';

const SIDE_MIN = 360;
const SIDE_MIN_H = 180;
const sideMax = () => Math.max(SIDE_MIN, Math.round(window.innerWidth * 0.7));
const sideMaxH = () => Math.round(window.innerHeight * 0.7);

export function useSidePanel(below: boolean) {
  const [width, setWidth] = useState(() => Math.min(loadViewerPrefs().side ?? 560, sideMax()));
  const [height, setHeight] = useState(() => Math.min(loadViewerPrefs().sideH ?? 340, sideMaxH()));
  const [resizing, setResizing] = useState(false);
  const clamp = (v: number) => (below ? Math.min(sideMaxH(), Math.max(SIDE_MIN_H, v)) : Math.min(sideMax(), Math.max(SIDE_MIN, v)));
  const size = below ? height : width;
  const set = (v: number) => (below ? setHeight(v) : setWidth(v));
  const key = below ? 'sideH' : 'side';

  const startResize = (e: RPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const p0 = below ? e.clientY : e.clientX;
    const s0 = size;
    let v = s0;
    setResizing(true);
    const move = (ev: PointerEvent) => { v = clamp(s0 + (p0 - (below ? ev.clientY : ev.clientX))); set(v); };
    const up = () => {
      setResizing(false); saveViewerPref(key, v);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const nudge = (d: number) => { const v = clamp(size + d); set(v); saveViewerPref(key, v); };
  /** Flèches du clavier sur la poignée. */
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === (below ? 'ArrowUp' : 'ArrowLeft')) { e.preventDefault(); nudge(32); }
    if (e.key === (below ? 'ArrowDown' : 'ArrowRight')) { e.preventDefault(); nudge(-32); }
  };
  return { style: below ? { height } : { width }, resizing, startResize, onKeyDown };
}
