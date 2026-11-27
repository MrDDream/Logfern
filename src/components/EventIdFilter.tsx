// Filtre par ID d'événement Windows : liste des ID présents dans le fichier (les plus fréquents d'abord),
// avec leur libellé quand il est connu, à cocher. On peut aussi saisir des numéros directement.

import { useMemo, useState } from 'react';
import { usePrefs } from '../prefs';
import { fmtNum } from '../lib/format';
import { usePopover } from './usePopover';

export interface EventIdOption { id: string; count: number; label: string }

interface Props {
  options: EventIdOption[];
  selected: ReadonlySet<string>;
  onChange: (ids: ReadonlySet<string>) => void;
}

/** Nombre maximal de lignes affichées dans la liste (le champ de recherche permet d'atteindre les autres). */
const MAX_ROWS = 150;

export function EventIdFilter({ options, selected, onChange }: Props) {
  const { t } = usePrefs();
  const V = t.viewer;
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const [text, setText] = useState('');

  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    // Plusieurs numéros saisis (« 4625, 4776 ») : on montre exactement ceux-là
    const typed = q.match(/\d+/g);
    const list = !q ? options
      : typed && typed.length > 1 ? options.filter((o) => typed.includes(o.id))
        : options.filter((o) => o.id.startsWith(q) || o.label.toLowerCase().includes(q));
    return list.slice(0, MAX_ROWS);
  }, [options, text]);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange(next);
  };
  /** Entrée dans le champ : sélectionne tous les numéros saisis qui existent dans le fichier. */
  const selectTyped = () => {
    const typed = text.match(/\d+/g);
    if (!typed) return;
    const known = new Set(options.map((o) => o.id));
    const next = new Set(selected);
    for (const id of typed) if (known.has(id)) next.add(id);
    onChange(next);
    setText('');
  };

  return (
    <div className="popover-wrap" ref={ref}>
      <button type="button" className="btn toggle eventid-btn" aria-pressed={selected.size > 0} aria-expanded={open} aria-haspopup="dialog" title={V.eventIdTitle} onClick={() => setOpen(!open)}>
        <span className="mono" aria-hidden="true">ID</span>
        <span className="wide">{V.eventId}</span>
        {selected.size > 0 && <span className="lv lv-info" style={{ minWidth: 22 }}>{selected.size}</span>}
      </button>
      {open && (
        <div className="popover eventids" role="dialog" aria-label={V.eventId}>
          <input className="field mono" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} autoFocus
            placeholder={V.eventIdPlaceholder} aria-label={V.eventIdPlaceholder} value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); selectTyped(); } }} />
          <div className="eventid-list" role="group" aria-label={V.eventId}>
            {shown.map((o) => (
              <label key={o.id} className="eventid-row">
                <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggle(o.id)} />
                <span className="mono id">{o.id}</span>
                <span className="name">{o.label}</span>
                <span className="count">{fmtNum(o.count)}</span>
              </label>
            ))}
            {shown.length === 0 && <span className="muted" style={{ fontSize: 13, padding: '6px 4px' }}>{V.eventIdNone}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={selected.size === 0} onClick={() => onChange(new Set())}>{V.whenClear}</button>
            <span className="muted" style={{ fontSize: 12.5, marginLeft: 'auto' }}>{V.eventIdCount(fmtNum(options.length))}</span>
          </div>
        </div>
      )}
    </div>
  );
}
