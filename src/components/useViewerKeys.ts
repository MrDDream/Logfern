// Raccourcis clavier d'un lecteur (↑ ↓ j k, /, c, b, Échap) et fin d'un glisser sur la frise.
// Les gestionnaires sont relus à chaque rendu par une ref : l'écoute n'est posée qu'une fois.

import { useEffect, useRef, type RefObject } from 'react';

export interface ViewerKeys {
  /** Échap hors saisie : ferme ce qui est ouvert ; renvoie vrai si quelque chose a été fermé. */
  escape: () => boolean;
  /** Échap dans la zone de recherche : l'efface ; renvoie faux si elle était déjà vide. */
  clearSearch: () => boolean;
  move: (delta: number) => void;
  context: () => void;
  pin: () => void;
  pointerUp: () => void;
}

/** @param active faux pour un onglet en arrière-plan, qui ignore alors le clavier */
export function useViewerKeys(active: boolean, searchEl: RefObject<HTMLInputElement | null>, keys: ViewerKeys): void {
  const ref = useRef({ active, keys });
  ref.current = { active, keys };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { active: on, keys: k } = ref.current;
      if (!on) return;
      const target = e.target as HTMLElement | null;
      const tag = (target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === 'Escape') {
        if (typing) {
          if (target === searchEl.current && k.clearSearch()) e.preventDefault(); else target?.blur();
        } else if (k.escape()) e.preventDefault();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); searchEl.current?.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); k.move(1); }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); k.move(-1); }
      else if (e.key === 'c') { e.preventDefault(); k.context(); }
      else if (e.key === 'b') { e.preventDefault(); k.pin(); }
    };
    const onUp = () => ref.current.keys.pointerUp();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', onUp);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerup', onUp); };
  }, [searchEl]);
}
