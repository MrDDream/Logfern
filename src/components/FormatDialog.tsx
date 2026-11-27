// Fenêtre « Format personnalisé » : motif à groupes nommés, aperçu en direct sur le début du fichier,
// enregistrement du format pour les prochains fichiers qui lui ressemblent.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrefs } from '../prefs';
import { compileFormat, FORMAT_PRESETS, matchRate, parseWith } from '../lib/customFormat';
import { fmtFull } from '../lib/format';
import { LV_SHORT, type LogEntry } from '../lib/types';
import { savedActions, useSaved } from '../saved';
import { IconClose } from './Icons';

interface Props {
  entries: LogEntry[];
  onApply: (re: RegExp) => void;
  onClose: () => void;
}

export function FormatDialog({ entries, onApply, onClose }: Props) {
  const { t } = usePrefs();
  const F = t.format;
  const saved = useSaved();
  const [pattern, setPattern] = useState(FORMAT_PRESETS[0].pattern);
  const [name, setName] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const compiled = useMemo(() => compileFormat(pattern), [pattern]);
  const re = 're' in compiled ? compiled.re : null;
  const error = 'error' in compiled ? compiled.error : '';
  const lines = useMemo(() => entries.slice(0, 6).map((e) => e.raw.split('\n')[0]), [entries]);
  const rate = useMemo(() => (re ? matchRate(re, entries) : 0), [re, entries]);
  const apply = (save: boolean) => {
    if (!re) return;
    if (save && name.trim()) savedActions.saveFormat({ name: name.trim(), pattern });
    onApply(re);
  };

  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel modal format-dialog" role="dialog" aria-modal="true" aria-labelledby="format-title" tabIndex={-1} ref={box}>
        <div className="side-head">
          <b id="format-title" style={{ flex: 1, fontSize: 16, color: 'var(--text-strong)' }}>{F.title}</b>
          <button className="icon-btn" type="button" aria-label={t.help.close} title={t.help.close} onClick={onClose}><IconClose size={18} /></button>
        </div>
        <div className="help-body">
          <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{F.intro}</p>
          <div className="section">
            <span className="lbl">{F.examples}</span>
            <div className="opts">
              {[...FORMAT_PRESETS, ...saved.formats].map((p) => (
                <button key={p.name} type="button" className="opt mono" aria-pressed={p.pattern === pattern} onClick={() => setPattern(p.pattern)}>{p.name}</button>
              ))}
            </div>
          </div>
          <label className="section">
            <span className="lbl">{F.pattern}</span>
            <textarea className="field" rows={3} spellCheck={false} value={pattern} onChange={(e) => setPattern(e.target.value)} aria-invalid={!!error} />
            {error && <span role="alert" className="alert" style={{ fontSize: 13 }}>{error === 'groups' ? F.needGroups : F.invalid(error)}</span>}
          </label>
          <div className="section">
            <div className="section-head"><span className="lbl">{F.preview}</span>{re && <span style={{ fontSize: 12.5, color: rate < 0.5 ? 'var(--warn-text)' : 'var(--text-2)' }}>{F.rate(Math.round(rate * 100))}</span>}</div>
            <div className="format-preview">
              {lines.map((line, i) => {
                const p = re ? parseWith(re, line) : null;
                return (
                  <div key={i} className={p ? 'ok' : 'ko'}>
                    <code className="raw">{line}</code>
                    {p
                      ? <span className="parsed"><span className={'lv lv-' + (p.level ?? 'none')}>{LV_SHORT[p.level ?? 'none']}</span><span className="mono muted">{p.time !== null ? fmtFull(p.time) : '—'}</span><span className="mono">{p.source ?? '—'}</span><span className="mono msg">{p.msg}</span></span>
                      : <span className="muted" style={{ fontSize: 12.5 }}>{F.noMatch}</span>}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="saved-form">
            <input className="field" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={F.namePlaceholder} aria-label={F.namePlaceholder} maxLength={40} />
            <button type="button" className="btn btn-sm" disabled={!re || !name.trim()} onClick={() => apply(true)}>{F.saveApply}</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!re} onClick={() => apply(false)}>{F.apply}</button>
          </div>
          {saved.formats.length > 0 && (
            <div className="hl-list">
              {saved.formats.map((f) => (
                <button key={f.name} type="button" className="hl-chip hl-1" onClick={() => savedActions.removeFormat(f.name)} aria-label={F.remove(f.name)} title={F.remove(f.name)}><span className="mono">{f.name}</span><IconClose size={13} /></button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
