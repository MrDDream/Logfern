// Menu « Filtres et surlignages » : filtres enregistrés à réappliquer, et mots-clés à colorer dans la liste.

import { useState, type ChangeEvent } from 'react';
import { cleanPrefs, usePrefs } from '../prefs';
import { download } from '../lib/download';
import { exportSettings, HIGHLIGHT_COLORS, importSettings, savedActions, useSaved, type SavedFilter } from '../saved';
import { IconBookmark, IconClose } from './Icons';
import { usePopover } from './usePopover';

interface Props {
  /** Filtres actuellement appliqués, pour les enregistrer. */
  current: Omit<SavedFilter, 'name'>;
  /** Vrai si un filtre au moins est actif. */
  canSave: boolean;
  onApply: (f: SavedFilter) => void;
}

/** Texte d'un fichier choisi (avec repli pour les environnements sans `Blob.text`). */
function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text().catch(() => '');
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ''));
    r.onerror = () => resolve('');
    r.readAsText(file);
  });
}

export function SavedPanel({ current, canSave, onApply }: Props) {
  const { prefs, set, t } = usePrefs();
  const S = t.saved;
  const saved = useSaved();
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = importSettings(await readText(file));
    if (!res) { setStatus({ ok: false, text: S.importFailed }); return; }
    // Les réglages d'affichage du fichier sont validés avant d'être appliqués
    const display = cleanPrefs(res.display);
    if (Object.keys(display).length) set(display);
    setStatus({ ok: true, text: S.imported(res.filters, res.highlights, res.formats, res.rules) });
  };
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [color, setColor] = useState(1);

  const save = () => {
    if (!name.trim() || !canSave) return;
    savedActions.saveFilter({ ...current, name: name.trim() });
    setName('');
  };
  const addHighlight = () => {
    if (!text.trim()) return;
    savedActions.addHighlight({ text: text.trim(), color });
    setText('');
  };

  return (
    <div className="popover-wrap" ref={ref}>
      <button type="button" className="icon-btn" aria-expanded={open} aria-haspopup="dialog" aria-label={S.button} title={S.button} onClick={() => setOpen(!open)}>
        <IconBookmark size={19} />
      </button>
      {open && (
        <div className="popover saved" role="dialog" aria-label={S.button}>
          <div className="section">
            <span className="lbl">{S.filters}</span>
            {saved.filters.length === 0 && <span className="muted" style={{ fontSize: 13 }}>{S.none}</span>}
            {saved.filters.map((f) => (
              <div key={f.name} className="saved-row">
                <button type="button" className="fv" onClick={() => { onApply(f); setOpen(false); }} title={S.apply(f.name)}>
                  <b>{f.name}</b>
                  <span className="mono muted">{[f.query, f.source && 'source: ' + f.source, f.eventIds?.length && 'ID ' + f.eventIds.join(', '), f.when && [f.when.dayFrom, f.when.dayTo].filter(Boolean).join(' → '), f.when && (f.when.timeFrom || f.when.timeTo) && (f.when.timeFrom || '…') + ' → ' + (f.when.timeTo || '…')].filter(Boolean).join(' · ') || '—'}</span>
                </button>
                <button type="button" className="fv-x" onClick={() => savedActions.removeFilter(f.name)} aria-label={S.remove(f.name)} title={S.remove(f.name)}><IconClose size={14} /></button>
              </div>
            ))}
            <form className="saved-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <input className="field" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={S.namePlaceholder} aria-label={S.namePlaceholder} maxLength={40} disabled={!canSave} />
              <button type="submit" className="btn btn-sm" disabled={!canSave || !name.trim()}>{S.save}</button>
            </form>
            {!canSave && <span className="muted" style={{ fontSize: 12.5 }}>{S.nothing}</span>}
          </div>

          <div className="section">
            <span className="lbl">{S.highlights}</span>
            {saved.highlights.length === 0 && <span className="muted" style={{ fontSize: 13 }}>{S.noneHl}</span>}
            <div className="hl-list">
              {saved.highlights.map((h) => (
                <button key={h.text} type="button" className={'hl-chip hl-' + h.color} onClick={() => savedActions.removeHighlight(h.text)} aria-label={S.removeHl(h.text)} title={S.removeHl(h.text)}>
                  <span className="mono">{h.text}</span><IconClose size={13} />
                </button>
              ))}
            </div>
            <form className="saved-form" onSubmit={(e) => { e.preventDefault(); addHighlight(); }}>
              <input className="field mono" type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={S.hlPlaceholder} aria-label={S.hlPlaceholder} maxLength={80} />
              <button type="submit" className="btn btn-sm" disabled={!text.trim()}>{S.add}</button>
            </form>
            <div className="swatches" role="group" aria-label={S.colors}>
              {HIGHLIGHT_COLORS.map((c) => (
                <button key={c} type="button" className={'swatch hl-' + c} aria-pressed={color === c} aria-label={S.color(c)} title={S.color(c)} onClick={() => setColor(c)} />
              ))}
            </div>
          </div>

          <div className="section">
            <span className="lbl">{S.settings}</span>
            <span className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>{S.settingsHint}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={() => { download(S.settingsFile + '.json', exportSettings(prefs), 'application/json'); setStatus({ ok: true, text: S.exported }); }}>{S.exportSettings}</button>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                {S.importSettings}
                <input className="sr" type="file" accept=".json,application/json" onChange={importFile} />
              </label>
            </div>
            {status && <span role={status.ok ? 'status' : 'alert'} className={status.ok ? 'muted' : 'alert'} style={{ fontSize: 12.5 }}>{status.text}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
