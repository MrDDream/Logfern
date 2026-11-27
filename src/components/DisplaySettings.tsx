// Menu « Affichage » : espacement, taille du texte, police des logs, fuseau horaire et colonnes.

import { DEFAULT_DISPLAY, usePrefs, type Density, type LogFont, type TextSize, type Theme, type UiPrefs } from '../prefs';
import { IconSliders } from './Icons';
import { usePopover } from './usePopover';

interface Props {
  onCustomFormat?: () => void;
  /** Suivi en direct du fichier : proposé seulement s'il peut être relu et qu'il est susceptible de grossir. */
  live?: boolean;
  onToggleLive?: () => void;
}

export function DisplaySettings({ onCustomFormat, live, onToggleLive }: Props) {
  const { prefs, set, t } = usePrefs();
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();

  const s = t.settings;
  const group = <K extends string>(label: string, values: Record<K, string>, cur: K, pick: (v: K) => void) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span className="lbl">{label}</span>
      <div className="opts" role="group" aria-label={label}>
        {(Object.keys(values) as K[]).map((k) => (
          <button key={k} type="button" className="opt" aria-pressed={cur === k} onClick={() => pick(k)}>{values[k]}</button>
        ))}
      </div>
    </div>
  );
  const check = (label: string, key: 'lineNumbers' | 'delta') => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
      <input type="checkbox" checked={prefs[key]} onChange={(e) => set({ [key]: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
      {label}
    </label>
  );

  return (
    <div className="popover-wrap" ref={ref}>
      <button type="button" className="icon-btn" aria-expanded={open} aria-haspopup="dialog" aria-label={s.button} title={s.button} onClick={() => setOpen(!open)}>
        <IconSliders size={19} />
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label={s.title}>
          {group<Theme>(s.theme, s.themes, prefs.theme, (v) => set({ theme: v }))}
          {group<Density>(s.density, s.densities, prefs.density, (v) => set({ density: v }))}
          {group<TextSize>(s.textSize, s.sizes, prefs.textSize, (v) => set({ textSize: v }))}
          {group<LogFont>(s.font, s.fonts, prefs.font, (v) => set({ font: v }))}
          {group<UiPrefs['tz']>(s.timeZone, s.zones, prefs.tz, (v) => set({ tz: v }))}
          {group<UiPrefs['detailPos']>(s.detailPos, s.positions, prefs.detailPos, (v) => set({ detailPos: v }))}
          {check(s.lineNumbers, 'lineNumbers')}
          {check(s.delta, 'delta')}
          {onToggleLive && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }} title={t.viewer.liveTitle}>
              <input type="checkbox" checked={!!live} onChange={onToggleLive} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
              {t.viewer.live}
            </label>
          )}
          {onCustomFormat && <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setOpen(false); onCustomFormat(); }}>{t.format.button}</button>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set(DEFAULT_DISPLAY)}>{s.reset}</button>
            <span className="muted mono" style={{ marginLeft: 'auto', fontSize: 11.5 }} title={s.version}>logfern {__APP_VERSION__}</span>
          </div>
        </div>
      )}
    </div>
  );
}
