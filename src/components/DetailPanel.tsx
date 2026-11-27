// Panneau latéral (ou feuille sur mobile) détaillant l'entrée sélectionnée.

import { useMemo } from 'react';
import { flatten, type FlatField } from '../lib/parse';
import { fmtFull, fmtNum } from '../lib/format';
import { FMT_LABEL, LV_LABEL, LV_SHORT, type LogEntry } from '../lib/types';
import type { GroupInfo } from '../lib/view';
import { IconClose, IconContext, IconCopy, IconDown, IconFilter, IconSearch, IconUp } from './Icons';

interface Props {
  entry: LogEntry;
  group: GroupInfo | null;
  kind: string | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onContext: () => void;
  onSource: () => void;
  onSimilar: () => void;
  onCopy: () => void;
  onSearchValue: (v: string) => void;
}

const smallBtn = { minHeight: 38, padding: '0 12px', fontSize: 13 } as const;

export function DetailPanel({ entry: sel, group: g, kind, onClose, onPrev, onNext, onContext, onSource, onSimilar, onCopy, onSearchValue }: Props) {
  const fields = useMemo(() => {
    const fl: FlatField[] = [];
    if (sel.fields && typeof sel.fields === 'object') flatten(sel.fields, null, 0, fl);
    return fl;
  }, [sel]);
  const sys = sel.fields?.['Système'] as { Channel?: string } | undefined;
  const chan = sys?.Channel;

  return (
    <>
      <button className="sheet-backdrop" type="button" aria-label="Fermer le détail" onClick={onClose} />
      <aside className="panel detail" aria-label="Détail de l’entrée">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 16px', borderBottom: '1px solid #1F262A', flex: 'none' }}>
          <span className={'lv lv-' + sel.lv}>{LV_SHORT[sel.lv]}</span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: '#A7B3B8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            N° {sel.n} · {kind || FMT_LABEL[sel.format]}{chan ? ' · ' + chan : ''}
          </span>
          <button className="icon-btn" type="button" aria-label="Entrée précédente" title="Entrée précédente (↑)" onClick={onPrev}><IconUp size={18} /></button>
          <button className="icon-btn" type="button" aria-label="Entrée suivante" title="Entrée suivante (↓)" onClick={onNext}><IconDown size={18} /></button>
          <button className="icon-btn" type="button" aria-label="Fermer le détail" title="Fermer (Échap)" onClick={onClose}><IconClose size={18} /></button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '16px 16px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <pre className="codebox" style={{ fontSize: 13.5, color: '#F1F5F6', background: 'transparent', border: 0, padding: 0, maxHeight: 'none' }}>
            {sel.full || sel.msg || '(vide)'}
          </pre>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              <span className="lbl">Horodatage</span>
              <span style={{ fontSize: 13, color: '#E7EDEF' }}>{sel.time !== null ? fmtFull(sel.time, sel.timeOnly) : 'Sans horodatage'}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              <span className="lbl">Niveau</span>
              <span style={{ fontSize: 13, color: '#E7EDEF' }}>{LV_LABEL[sel.lv]}{sel.levelGuess ? ' (déduit du contenu)' : ''}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, gridColumn: '1 / -1' }}>
              <span className="lbl">Source</span>
              <span className="mono" style={{ fontSize: 13, color: '#E7EDEF', wordBreak: 'break-word' }}>{sel.source || '—'}</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button className="btn" type="button" onClick={onContext} style={smallBtn}><IconContext size={15} />Voir le contexte</button>
            {sel.source && <button className="btn" type="button" onClick={onSource} style={smallBtn}><IconFilter size={15} />Cette source</button>}
            <button className="btn" type="button" onClick={onSimilar} style={smallBtn}><IconSearch size={15} />Messages similaires</button>
            <button className="btn" type="button" onClick={onCopy} style={smallBtn}><IconCopy size={15} />Copier</button>
          </div>

          {g && g.count > 1 && (
            <div style={{ padding: '10px 12px', borderRadius: 9, background: '#132219', border: '1px solid #22402F', fontSize: 13, lineHeight: 1.5, color: '#D6EEDD' }}>
              {fmtNum(g.count)} occurrences de ce message
              {g.first !== null && g.last !== null ? ', du ' + fmtFull(g.first, sel.timeOnly) + ' au ' + fmtFull(g.last, sel.timeOnly) : ''}.
            </div>
          )}

          {sel.extra.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="lbl">Suite (trace de pile)</span>
              <pre className="codebox" style={{ color: '#FFB4AC' }}>{sel.extra.join('\n')}</pre>
            </div>
          )}

          {fields.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span className="lbl">Champs</span>
                <span style={{ fontSize: 12, color: '#8A979D' }}>cliquez une valeur pour la rechercher</span>
              </div>
              <div>
                {fields.map((f, i) => (
                  <div key={i} className="fr">
                    <span className="fk" style={{ paddingLeft: f.depth * 14 }} title={f.k}>{f.k}</span>
                    {f.kind === 'obj'
                      ? <span className="tv-obj">{f.v}</span>
                      : <button type="button" className={'fv tv-' + f.kind} onClick={() => onSearchValue(f.v)} title="Rechercher cette valeur">{f.v}</button>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <details>
            <summary className="lbl" style={{ cursor: 'pointer', padding: '6px 0' }}>Entrée brute</summary>
            <pre className="codebox" style={{ color: '#B4BEC4', marginTop: 8 }}>{sel.raw}</pre>
          </details>
        </div>
      </aside>
    </>
  );
}
