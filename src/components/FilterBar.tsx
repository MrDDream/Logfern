// Ligne des filtres : puces de niveau, épingles, pastilles des filtres actifs, jours et heures, « aller à l'heure ».

import { usePrefs } from '../prefs';
import type { Issue } from '../lib/diagnose';
import { fmtAxis, fmtClockOfDay, fmtDay, fmtNum, toDateInput, toTimeInput } from '../lib/format';
import type { LoadedData } from '../lib/load';
import { LEVELS, type LevelKey } from '../lib/types';
import { ALL_LEVELS } from '../lib/view';
import { IconClock, IconClose, IconPin } from './Icons';
import type { FilterState } from './useFilters';
import { WhenFilter } from './WhenFilter';

interface Props {
  data: LoadedData;
  f: FilterState;
  /** Nombre d'entrées par niveau, compte tenu des autres filtres. */
  counts: Record<LevelKey, number>;
  /** Problème diagnostiqué servant de filtre. */
  issue: Issue | null;
  multiDay: boolean;
  resultText: string;
  onGoto: (value: string) => void;
}

interface Pill { key: string; label: string; value: string; aria: string; clear: () => void }

export function FilterBar({ data, f, counts, issue, multiDay, resultText, onGoto }: Props) {
  const { prefs: ui, t } = usePrefs();
  const V = t.viewer;
  const span = data.tMax - data.tMin;
  const { when, period } = f;

  const pills: Pill[] = [];
  if (f.queryInput) pills.push({ key: 'q', label: f.regex ? V.pill.regex : V.pill.text, value: f.queryInput, aria: V.removeSearch, clear: f.clearQuery });
  if (f.source) pills.push({ key: 's', label: V.pill.source, value: f.source, aria: V.removeSource, clear: () => f.setSource('', true) });
  if (period) pills.push({ key: 'p', label: V.pill.period, value: fmtAxis(period[0], period[1] - period[0]) + ' → ' + fmtAxis(period[1], period[1] - period[0]), aria: V.removePeriod, clear: f.clearPeriod });
  if (!f.allLevels) pills.push({ key: 'l', label: V.pill.levels, value: LEVELS.filter((l) => f.levels[l] && (data.lvTotals[l] || 0) > 0).map((l) => t.levels[l]).join(', '), aria: V.removeLevels, clear: () => f.changeLevels(ALL_LEVELS()) });
  if (f.eventIds.size) pills.push({ key: 'e', label: V.pill.eventId, value: [...f.eventIds].sort((a, b) => +a - +b).join(', '), aria: V.removeEventIds, clear: () => f.setEventIds(new Set(), true) });
  if (when && (when.dayFrom !== null || when.dayTo !== null)) {
    const a = when.dayFrom !== null ? fmtDay(when.dayFrom) : '…';
    const b = when.dayTo !== null ? fmtDay(when.dayTo) : '…';
    pills.push({ key: 'd', label: V.pill.days, value: a === b ? a : a + ' → ' + b, aria: V.removeDays, clear: () => f.setWhenInput({ ...f.whenInput, dayFrom: '', dayTo: '' }, true) });
  }
  if (when && (when.timeFrom !== null || when.timeTo !== null)) {
    const value = when.timeFrom !== null && when.timeTo !== null ? fmtClockOfDay(when.timeFrom) + ' → ' + fmtClockOfDay(when.timeTo)
      : when.timeFrom !== null ? V.hoursAfter(fmtClockOfDay(when.timeFrom)) : V.hoursBefore(fmtClockOfDay(when.timeTo!));
    pills.push({ key: 'h', label: V.pill.hours, value, aria: V.removeHours, clear: () => f.setWhenInput({ ...f.whenInput, timeFrom: '', timeTo: '' }, true) });
  }
  if (issue) pills.push({ key: 'i', label: V.pill.issue, value: issue.rule.title[ui.lang], aria: V.removeIssue, clear: f.clearIssue });

  return (
    <div className="filters">
      {LEVELS.filter((l) => (data.lvTotals[l] || 0) > 0).map((l) => {
        const on = !f.allLevels && f.levels[l];
        return (
          <button key={l} className="chip" type="button" aria-pressed={on}
            title={f.allLevels ? V.chipOnly(t.levels[l]) : on ? V.chipRemove(t.levels[l]) : V.chipAdd(t.levels[l])}
            onClick={() => f.clickLevel(l)}>
            <span className={'dot dot-' + l} />{t.levels[l]}<span className="cnt">{fmtNum(counts[l])}</span>
          </button>
        );
      })}
      {f.pins.size > 0 && (
        <button className="chip" type="button" aria-pressed={f.onlyPins} title={V.pinnedTitle} onClick={() => f.setOnlyPins(!f.onlyPins)}>
          <IconPin size={14} />{V.pinned}<span className="cnt">{fmtNum(f.pins.size)}</span>
        </button>
      )}
      {pills.map((pl) => (
        <button key={pl.key} className="pill" type="button" onClick={pl.clear} aria-label={pl.aria} title={V.removeFilter}>
          {pl.label} <b>{pl.value}</b><IconClose size={14} width={2.4} />
        </button>
      ))}
      {f.range && <button className="btn btn-sm" type="button" onClick={f.zoomIn}>{V.histZoom}</button>}
      {f.zoom && !f.range && <button className="btn btn-sm" type="button" onClick={f.clearPeriod}>{V.histReset}</button>}
      {pills.length > 1 && <button className="btn btn-ghost btn-sm" type="button" onClick={f.reset}>{V.clearAll}</button>}
      <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {span > 0 && (
          <WhenFilter key={ui.tz} value={f.whenInput} multiDay={multiDay} minDay={toDateInput(data.tMin)} maxDay={toDateInput(data.tMax)}
            onChange={(v) => f.setWhenInput(v)} />
        )}
        {span > 0 && (
          <label className="goto hide-sm" title={V.gotoTime}>
            <IconClock size={14} /><span className="sr">{V.gotoTime}</span>
            <input key={ui.tz} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} size={multiDay ? 19 : 8} placeholder={toTimeInput(data.tMin, multiDay)}
              onKeyDown={(e) => { if (e.key === 'Enter') onGoto(e.currentTarget.value); }} onChange={(e) => { if (/:\d{2}:\d{2}$/.test(e.target.value.trim())) onGoto(e.target.value); }} />
          </label>
        )}
        <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{resultText}</span>
      </span>
    </div>
  );
}
