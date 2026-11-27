// Barre d'outils du lecteur : recherche, source, ID d'événement, affichage, export, filtres enregistrés, réglages.

import { useId, useMemo, type ReactNode, type RefObject } from 'react';
import { usePrefs } from '../prefs';
import { fmtNum } from '../lib/format';
import type { LoadedData } from '../lib/load';
import type { collectKeys } from '../lib/query';
import { winEventLabel } from '../lib/winEvents';
import { EventIdFilter, type EventIdOption } from './EventIdFilter';
import { IconCopy, IconDownload, IconGroup, IconNewest, IconSource, IconWrap } from './Icons';
import { SavedPanel } from './SavedPanel';
import { SearchBox } from './SearchBox';
import type { FilterState } from './useFilters';
import { usePopover } from './usePopover';

export type ExportFormat = 'text' | 'csv' | 'json';
export interface DisplayToggles { group: boolean; newest: boolean; wrap: boolean }

interface Props {
  data: LoadedData;
  f: FilterState;
  keys: ReturnType<typeof collectKeys>;
  searchRef: RefObject<HTMLInputElement | null>;
  display: DisplayToggles;
  onDisplay: (k: keyof DisplayToggles) => void;
  onCopy: () => void;
  onExport: (format: ExportFormat) => void;
  onSavedApplied: (name: string) => void;
  /** Menu des réglages d'affichage (rendu par le lecteur). */
  settings: ReactNode;
}

export function Toolbar({ data, f, keys, searchRef, display, onDisplay, onCopy, onExport, onSavedApplied, settings }: Props) {
  const { prefs, t } = usePrefs();
  const lang = prefs.lang;
  const V = t.viewer;
  const uid = useId();
  const menu = usePopover<HTMLDivElement>();
  // ID d'événement présents (journaux Windows), les plus fréquents d'abord
  const eventOptions = useMemo<EventIdOption[]>(() => {
    if (!data.fmt.windows) return [];
    const m = new Map<string, { count: number; provider: string }>();
    for (const e of data.entries) {
      if (!e.win || !e.win.id) continue;
      const x = m.get(e.win.id);
      if (x) x.count++; else m.set(e.win.id, { count: 1, provider: e.win.provider });
    }
    return [...m.entries()].sort((a, b) => b[1].count - a[1].count || +a[0] - +b[0])
      .map(([id, x]) => ({ id, count: x.count, label: winEventLabel(id, x.provider, lang) }));
  }, [data, lang]);
  const pick = (run: () => void) => () => { menu.setOpen(false); run(); };
  return (
    <div className="toolbar">
      <SearchBox f={f} entries={data.entries} keys={keys} merged={!!data.merged} inputRef={searchRef} />
      <div className="searchbox" style={{ flex: '0 1 190px', minWidth: 140 }}>
        <IconSource />
        <label className="sr" htmlFor={uid + 'src'}>{V.sourceLabel}</label>
        <input id={uid + 'src'} className="bare mono" type="text" list={uid + 'srcs'} autoComplete="off" spellCheck={false} placeholder={V.sourcePlaceholder}
          value={f.source} onChange={(e) => f.setSource(e.target.value)} style={{ flex: 1, minWidth: 0, fontSize: 13 }} />
        <datalist id={uid + 'srcs'}>
          {data.sources.map((so) => <option key={so.value} value={so.value}>{so.value + ' (' + fmtNum(so.count) + ')'}</option>)}
        </datalist>
      </div>
      {eventOptions.length > 0 && <EventIdFilter options={eventOptions} selected={f.eventIds} onChange={(ids) => f.setEventIds(ids)} />}
      <div className="seg" role="group" aria-label={V.display}>
        <button className="sbtn" type="button" aria-pressed={display.group} onClick={() => onDisplay('group')} aria-label={V.group} title={V.groupTitle}>
          <IconGroup /><span className="wide">{V.group}</span>
        </button>
        <button className="sbtn" type="button" aria-pressed={display.newest} onClick={() => onDisplay('newest')} aria-label={V.newest} title={V.newestTitle}>
          <IconNewest /><span className="wide">{V.newest}</span>
        </button>
        <button className="sbtn" type="button" aria-pressed={display.wrap} onClick={() => onDisplay('wrap')} aria-label={V.wrap} title={V.wrapTitle}>
          <IconWrap /><span className="wide">{V.wrap}</span>
        </button>
      </div>
      {/* Copier et exporter partagent un seul bouton, pour laisser de la place à la recherche */}
      <div className="popover-wrap" ref={menu.ref}>
        <button className="btn" type="button" aria-expanded={menu.open} aria-haspopup="menu" onClick={() => menu.setOpen(!menu.open)} aria-label={V.export} title={V.exportTitle} style={{ minHeight: 42 }}>
          <IconDownload /><span className="wide">{V.export}</span>
        </button>
        {menu.open && (
          <div className="popover menu" role="menu" aria-label={V.exportMenu}>
            <button type="button" role="menuitem" className="opt" onClick={pick(onCopy)}><IconCopy size={15} /> {V.exportCopy}</button>
            <button type="button" role="menuitem" className="opt" onClick={pick(() => onExport('text'))}>{V.exportText}</button>
            <button type="button" role="menuitem" className="opt" onClick={pick(() => onExport('csv'))}>{V.exportCsv}</button>
            <button type="button" role="menuitem" className="opt" onClick={pick(() => onExport('json'))}>{V.exportJson}</button>
          </div>
        )}
      </div>
      <SavedPanel
        current={{ query: f.queryInput, regex: f.regex, source: f.source, levels: f.levels, when: f.whenInput, eventIds: [...f.eventIds] }}
        canSave={!!f.queryInput.trim() || !!f.source || !f.allLevels || !!f.when || f.eventIds.size > 0}
        onApply={(s) => { f.apply(s); onSavedApplied(s.name); }} />
      {settings}
    </div>
  );
}
