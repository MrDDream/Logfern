// Barre d'onglets des fichiers ouverts, dans la barre supérieure du lecteur.

import { useEffect, useRef, type ChangeEvent, type KeyboardEvent } from 'react';
import { usePrefs } from '../prefs';
import { fmtNum, fmtSize } from '../lib/format';
import type { LoadedData } from '../lib/load';
import type { Issue } from '../lib/diagnose';
import type { ViewerState } from '../lib/recent';
import type { Format } from '../lib/types';
import { IconClose } from './Icons';

export interface Tab {
  id: number;
  data: LoadedData;
  issues: Promise<Issue[]>;
  /** Filtres à rétablir à l'ouverture (fichier récent). */
  initial?: ViewerState;
  /** Vrai si le fichier figure dans les fichiers récents : ses filtres sont alors mémorisés. */
  persist?: boolean;
  /** Poignée d'accès au fichier, pour le relire quand il change (suivi en direct). */
  handle?: FileSystemFileHandle;
}

/** Identifiant de l'onglet « Tous les fichiers » (vue fusionnée). */
export const MERGED_TAB = -1;

interface Props {
  tabs: Tab[];
  activeId: number;
  /** Onglets dont le fichier est suivi en direct. */
  live?: ReadonlySet<number>;
  onSelect: (id: number) => void;
  onClose: (id: number) => void;
  onOpen: (files: File[]) => void;
  /** Ouvre le sélecteur de fichiers natif (navigateurs qui savent rouvrir un fichier plus tard). */
  onPick?: () => void;
}

export function Tabs({ tabs, activeId, live, onSelect, onClose, onOpen, onPick }: Props) {
  const { t } = usePrefs();
  const strip = useRef<HTMLDivElement>(null);

  // Garde l'onglet actif visible quand la barre défile
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, tabs.length]);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length) onOpen(files);
    e.target.value = '';
  };

  // Flèches gauche / droite entre les onglets, Suppr pour fermer
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let j = -1;
    if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    else if (e.key === 'Delete') { e.preventDefault(); onClose(tabs[i].id); return; }
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect(tabs[j].id);
    strip.current?.querySelectorAll<HTMLElement>('.tab:not(.tab-all) [role="tab"]')[j]?.focus();
  };

  return (
    <div className="tabs-wrap">
      <div className="tabs" role="tablist" aria-label={t.tabs.aria} ref={strip}>
        {tabs.length > 1 && (
          <div role="presentation" className={'tab tab-all' + (activeId === MERGED_TAB ? ' active' : '')}>
            <button type="button" role="tab" aria-selected={activeId === MERGED_TAB} tabIndex={activeId === MERGED_TAB ? 0 : -1} className="tab-main" onClick={() => onSelect(MERGED_TAB)}>
              <span className="tab-name">{t.tabs.all}</span>
              <span className="tab-meta">{t.tabs.allMeta(tabs.length)}</span>
            </button>
          </div>
        )}
        {tabs.map((tab, i) => {
          const d = tab.data;
          const active = tab.id === activeId;
          const total = d.entries.length;
          const nErr = (d.lvTotals.error || 0) + (d.lvTotals.fatal || 0);
          const fmt = d.kind ? t.kinds[d.kind] : t.formats[(Object.keys(d.fmt) as Format[]).sort((a, b) => (d.fmt[b] || 0) - (d.fmt[a] || 0))[0]];
          return (
            <div key={tab.id} role="presentation" className={'tab' + (active ? ' active' : '')}>
              <button type="button" role="tab" aria-selected={active} aria-keyshortcuts="Delete" tabIndex={active ? 0 : -1} className="tab-main"
                title={d.fileName + ' · ' + fmtSize(d.fileSize) + ' · ' + fmt + ' — ' + t.tabs.closeKey}
                onClick={() => onSelect(tab.id)} onKeyDown={(e) => onKey(e, i)}>
                <span className="tab-name mono">{d.fileName}</span>
                <span className="tab-meta">
                  {live?.has(tab.id) && <><span className="live-dot on" aria-hidden="true" /><span className="sr">{t.viewer.liveOn} · </span></>}
                  {nErr > 0 && <span className="dot dot-error" aria-hidden="true" />}
                  {t.viewer.entries(fmtNum(total), total)} · {fmtSize(d.fileSize)}{active ? ' · ' + fmt : ''}
                </span>
              </button>
              {/* Une liste d'onglets ne peut contenir que des onglets : ce bouton est réservé à la souris et au
                  tactile ; au clavier et au lecteur d'écran, l'onglet se ferme avec Suppr (aria-keyshortcuts). */}
              <button type="button" className="tab-close" aria-hidden="true" tabIndex={-1} title={t.tabs.close(d.fileName)} onClick={() => onClose(tab.id)}>
                <IconClose size={14} width={2.2} />
              </button>
            </div>
          );
        })}
      </div>
      <label className="tab-add" title={t.tabs.open}>
        <span aria-hidden="true">+</span>
        <span className="sr">{t.tabs.open}</span>
        <input className="sr" type="file" multiple onChange={pick} onClick={(e) => { if (onPick) { e.preventDefault(); onPick(); } }} />
      </label>
    </div>
  );
}
