// Filtre « Jours et heures » : un jour ou une plage de jours, et une plage d'heures appliquée à chaque jour
// (entre deux heures, avant, ou après). Les heures se saisissent en 24 h, quel que soit le réglage du navigateur.

import { useState } from 'react';
import { usePrefs } from '../prefs';
import { parseClock } from '../lib/format';
import { IconCalendar } from './Icons';
import { usePopover } from './usePopover';

/** Valeurs saisies : dates au format AAAA-MM-JJ, heures en texte libre. */
export interface WhenInput { dayFrom: string; dayTo: string; timeFrom: string; timeTo: string }
export const NO_WHEN: WhenInput = { dayFrom: '', dayTo: '', timeFrom: '', timeTo: '' };

interface Props {
  value: WhenInput;
  onChange: (v: WhenInput) => void;
  /** Le fichier couvre plusieurs jours : le filtre de jours n'a de sens que dans ce cas. */
  multiDay: boolean;
  /** Premier et dernier jour du fichier (AAAA-MM-JJ), pour borner le calendrier. */
  minDay: string;
  maxDay: string;
}

export function WhenFilter({ value, onChange, multiDay, minDay, maxDay }: Props) {
  const { t } = usePrefs();
  const V = t.viewer;
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  // Les heures sont validées à la sortie du champ, pour ne pas filtrer sur une saisie incomplète
  const [draft, setDraft] = useState({ timeFrom: value.timeFrom, timeTo: value.timeTo });
  const [prev, setPrev] = useState(value);
  if (prev !== value) { setPrev(value); setDraft({ timeFrom: value.timeFrom, timeTo: value.timeTo }); }

  const active = !!(value.dayFrom || value.dayTo || value.timeFrom || value.timeTo);
  const bad = (text: string) => text.trim() !== '' && parseClock(text) === null;
  const commitTime = (key: 'timeFrom' | 'timeTo') => {
    const text = draft[key].trim();
    if (text === value[key] || bad(text)) return;
    onChange({ ...value, [key]: text });
  };
  const timeField = (key: 'timeFrom' | 'timeTo', label: string, placeholder: string) => (
    <label className="when-field">
      <span>{label}</span>
      <input className="field mono" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} placeholder={placeholder}
        value={draft[key]} aria-invalid={bad(draft[key])}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        onBlur={() => commitTime(key)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitTime(key); } }} />
    </label>
  );

  return (
    <div className="popover-wrap" ref={ref}>
      <button type="button" className="btn btn-sm toggle when-btn" aria-pressed={active} aria-expanded={open} aria-haspopup="dialog" title={V.whenTitle} onClick={() => setOpen(!open)}>
        <IconCalendar size={15} />{V.when}
      </button>
      {open && (
        <div className="popover when" role="dialog" aria-label={V.when}>
          {multiDay && (
            <fieldset>
              <legend className="lbl">{V.days}</legend>
              <div className="when-row">
                <label className="when-field">
                  <span>{V.dayFrom}</span>
                  {/* Choisir « Du » seul sélectionne ce jour : « Au » le suit tant qu'il n'a pas été réglé */}
                  <input className="field" type="date" min={minDay} max={maxDay} value={value.dayFrom}
                    onChange={(e) => onChange({ ...value, dayFrom: e.target.value, dayTo: value.dayTo && value.dayTo !== value.dayFrom ? value.dayTo : e.target.value })} />
                </label>
                <label className="when-field">
                  <span>{V.dayTo}</span>
                  <input className="field" type="date" min={value.dayFrom || minDay} max={maxDay} value={value.dayTo} onChange={(e) => onChange({ ...value, dayTo: e.target.value })} />
                </label>
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="lbl">{V.hours}</legend>
            <div className="when-row">
              {timeField('timeFrom', V.timeFrom, '08:00')}
              {timeField('timeTo', V.timeTo, '18:00')}
            </div>
            {(bad(draft.timeFrom) || bad(draft.timeTo)) && <span role="alert" className="alert" style={{ fontSize: 12.5 }}>{V.badClock}</span>}
            <span className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>{V.hoursHint}</span>
          </fieldset>
          <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} disabled={!active} onClick={() => onChange(NO_WHEN)}>{V.whenClear}</button>
        </div>
      )}
    </div>
  );
}
