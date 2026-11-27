// Défilement virtuel : seules les lignes visibles (plus une marge) sont montées dans le DOM.
// Suppose des lignes de hauteur identique ; la hauteur est mesurée sur une ligne réellement rendue.

import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';

/** Lignes rendues en plus, au-dessus et en dessous de la zone visible. */
const OVERSCAN = 12;

export interface Virtual {
  /** Faux tant que les mesures manquent (premier rendu, onglet caché, environnement sans mise en page). */
  active: boolean;
  start: number;
  end: number;
  rowH: number;
  /** Fait défiler pour rendre visible la ligne d'indice `i`. */
  reveal: (i: number) => void;
}

/**
 * @param ref conteneur défilant ; ses lignes portent l'attribut `data-row`
 * @param count nombre total de lignes
 * @param enabled faux pour désactiver (hauteurs variables)
 * @param measureKey change quand la hauteur des lignes peut avoir changé (réglages d'affichage)
 */
export function useVirtual(ref: RefObject<HTMLElement | null>, count: number, enabled: boolean, measureKey: string): Virtual {
  const [m, setM] = useState({ h: 0, row: 0 });
  const [first, setFirst] = useState(0);
  const hasRows = count > 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const measure = () => {
      const h = el.clientHeight;
      const r = el.querySelector<HTMLElement>('[data-row]');
      const row = r ? r.getBoundingClientRect().height : 0;
      // Onglet caché (hauteur nulle) : on garde les dernières mesures
      if (h === 0) return;
      setM((p) => (p.h === h && (row === 0 || p.row === row) ? p : { h, row: row || p.row }));
    };
    measure();
    // Les variables CSS des réglages sont posées après ce rendu : on remesure à l'image suivante
    const raf = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [ref, enabled, measureKey, hasRows]);

  const active = enabled && m.h > 0 && m.row > 0;

  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const onScroll = () => setFirst(Math.floor(el.scrollTop / m.row));
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref, active, m.row]);

  if (!active) return { active: false, start: 0, end: count, rowH: 0, reveal: () => {} };

  const visible = Math.ceil(m.h / m.row);
  const start = Math.max(0, Math.min(first - OVERSCAN, count - visible - OVERSCAN));
  const end = Math.min(count, Math.max(first, 0) + visible + OVERSCAN);
  const reveal = (i: number) => {
    const el = ref.current;
    if (!el) return;
    // L'en-tête collant masque le haut de la zone visible
    const head = el.querySelector<HTMLElement>('.head')?.offsetHeight ?? 0;
    const top = head + i * m.row;
    if (top - head < el.scrollTop) el.scrollTop = top - head;
    else if (top + m.row > el.scrollTop + el.clientHeight) el.scrollTop = top + m.row - el.clientHeight;
  };
  return { active: true, start, end, rowH: m.row, reveal };
}
