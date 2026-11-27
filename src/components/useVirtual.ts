// Défilement virtuel : seules les lignes visibles (plus une marge) sont montées dans le DOM.
// Deux modes : lignes de hauteur identique (calcul direct), ou hauteurs variables — retour à la ligne —
// où chaque ligne affichée est mesurée et les autres estimées.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

/** Lignes rendues en plus, au-dessus et en dessous de la zone visible. */
const OVERSCAN = 12;

export interface Virtual {
  /** Faux tant que les mesures manquent (premier rendu, onglet caché, environnement sans mise en page). */
  active: boolean;
  start: number;
  end: number;
  /** Hauteur des espaceurs à placer avant et après les lignes rendues. */
  before: number;
  after: number;
  /** Fait défiler pour rendre visible la ligne d'indice `i`. */
  reveal: (i: number) => void;
}

/** Arbre de Fenwick : sommes de hauteurs et recherche d'une position en O(log n). */
class Heights {
  private tree: Float64Array;
  private h: Float32Array;
  total: number;
  constructor(public n: number, estimate: number) {
    this.h = new Float32Array(n).fill(estimate);
    this.tree = new Float64Array(n + 1);
    for (let i = 1; i <= n; i++) {
      this.tree[i] += estimate;
      const j = i + (i & -i);
      if (j <= n) this.tree[j] += this.tree[i];
    }
    this.total = n * estimate;
  }
  /** Enregistre la hauteur mesurée d'une ligne ; renvoie vrai si elle a changé. */
  set(i: number, v: number): boolean {
    const d = v - this.h[i];
    if (Math.abs(d) < 0.5) return false;
    this.h[i] = v;
    this.total += d;
    for (let j = i + 1; j <= this.n; j += j & -j) this.tree[j] += d;
    return true;
  }
  /** Position du haut de la ligne `i` (somme des hauteurs précédentes). */
  offset(i: number): number {
    let s = 0;
    for (let j = Math.min(i, this.n); j > 0; j -= j & -j) s += this.tree[j];
    return s;
  }
  /** Indice de la ligne qui contient la position `y`. */
  indexAt(y: number): number {
    let pos = 0;
    let rest = y;
    for (let step = 1 << Math.floor(Math.log2(Math.max(1, this.n))); step > 0; step >>= 1) {
      const next = pos + step;
      if (next <= this.n && this.tree[next] <= rest) { pos = next; rest -= this.tree[next]; }
    }
    return Math.min(this.n - 1, pos);
  }
}

/**
 * @param ref conteneur défilant ; ses lignes portent `data-row` (et `data-idx`, leur indice, en hauteurs variables)
 * @param count nombre total de lignes
 * @param variable vrai si les lignes n'ont pas toutes la même hauteur (retour à la ligne)
 * @param measureKey change quand la hauteur des lignes peut avoir changé (réglages d'affichage)
 * @param listKey change quand la liste elle-même change (filtres) : les hauteurs mesurées sont oubliées
 */
export function useVirtual(ref: RefObject<HTMLElement | null>, count: number, variable: boolean, measureKey: string, listKey: unknown): Virtual {
  const [m, setM] = useState({ h: 0, w: 0, row: 0 });
  const [scroll, setScroll] = useState(0);
  const [version, setVersion] = useState(0);
  const hasRows = count > 0;

  // Taille de la zone visible et hauteur d'une ligne type
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const h = el.clientHeight;
      // Onglet caché (hauteur nulle) : on garde les dernières mesures
      if (h === 0) return;
      const r = el.querySelector<HTMLElement>('[data-row]');
      const row = r ? r.getBoundingClientRect().height : 0;
      const w = el.clientWidth;
      setM((p) => (p.h === h && p.w === w && (row === 0 || variable || p.row === row) ? p : { h, w, row: variable && p.row ? p.row : row || p.row }));
    };
    measure();
    // Les variables CSS des réglages sont posées après ce rendu : on remesure à l'image suivante
    const raf = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [ref, variable, measureKey, hasRows]);

  const active = m.h > 0 && m.row > 0;

  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    // Hauteur fixe : on ne redessine que lorsque la première ligne visible change
    const onScroll = () => setScroll(variable ? el.scrollTop : Math.floor(el.scrollTop / m.row) * m.row);
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref, active, variable, m.row]);

  // Hauteurs variables : estimation initiale = hauteur d'une ligne simple, remplacée par la mesure réelle.
  // Tout est oublié quand la liste, la largeur ou les réglages changent.
  const heights = useMemo(
    () => (variable && active ? new Heights(count, m.row) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [variable, active, count, m.row, m.w, measureKey, listKey],
  );
  const heightsRef = useRef(heights);
  heightsRef.current = heights;

  // Après chaque rendu, mesurer les lignes affichées ; si l'une a changé, recalculer les espaceurs
  useLayoutEffect(() => {
    const hs = heightsRef.current;
    const el = ref.current;
    if (!hs || !el) return;
    let changed = false;
    el.querySelectorAll<HTMLElement>('[data-row][data-idx]').forEach((row) => {
      const i = Number(row.dataset.idx);
      if (i < hs.n && hs.set(i, row.getBoundingClientRect().height)) changed = true;
    });
    // Mesurer puis redessiner est voulu ici : les espaceurs dépendent des hauteurs réelles
    // oxlint-disable-next-line react/set-state-in-effect
    if (changed) setVersion((v) => v + 1);
  });

  if (!active) return { active: false, start: 0, end: count, before: 0, after: 0, reveal: () => {} };

  if (heights) {
    void version; // dépendance de rendu : les hauteurs mesurées viennent de changer
    const first = heights.indexAt(scroll);
    const last = heights.indexAt(scroll + m.h);
    const start = Math.max(0, first - OVERSCAN);
    const end = Math.min(count, last + 1 + OVERSCAN);
    const before = heights.offset(start);
    const reveal = (i: number) => {
      const el = ref.current;
      if (!el) return;
      const head = el.querySelector<HTMLElement>('.head')?.offsetHeight ?? 0;
      const top = heights.offset(i);
      const bottom = heights.offset(i + 1);
      if (top < el.scrollTop) el.scrollTop = top;
      else if (bottom + head > el.scrollTop + el.clientHeight) el.scrollTop = bottom + head - el.clientHeight;
    };
    return { active: true, start, end, before, after: Math.max(0, heights.total - heights.offset(end)), reveal };
  }

  const first = Math.floor(scroll / m.row);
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
  return { active: true, start, end, before: start * m.row, after: (count - end) * m.row, reveal };
}
