// Menu « Affichage » : espacement, taille du texte, police des logs et numéros de ligne.

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_DISPLAY, usePrefs, type Density, type LogFont, type TextSize } from '../prefs';
import { IconSliders } from './Icons';

export function DisplaySettings() {
  const { prefs, set, t } = usePrefs();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Fermeture au clic extérieur ou avec Échap
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey, true); };
  }, [open]);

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

  return (
    <div className="popover-wrap" ref={wrap}>
      <button type="button" className="icon-btn" aria-expanded={open} aria-haspopup="dialog" aria-label={s.button} title={s.button} onClick={() => setOpen(!open)}>
        <IconSliders size={19} />
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label={s.title}>
          {group<Density>(s.density, s.densities, prefs.density, (v) => set({ density: v }))}
          {group<TextSize>(s.textSize, s.sizes, prefs.textSize, (v) => set({ textSize: v }))}
          {group<LogFont>(s.font, s.fonts, prefs.font, (v) => set({ font: v }))}
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={prefs.lineNumbers} onChange={(e) => set({ lineNumbers: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
            {s.lineNumbers}
          </label>
          <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => set(DEFAULT_DISPLAY)}>{s.reset}</button>
        </div>
      )}
    </div>
  );
}
