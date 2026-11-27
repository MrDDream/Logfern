// Écran d'accueil sur toute la largeur : dépôt de fichier et texte collé à gauche,
// exemples et formats reconnus à droite, fonctionnalités en bas.

import { useState, type ChangeEvent } from 'react';
import { usePrefs } from '../prefs';
import { Brand } from './Brand';
import { TopControls } from './TopControls';
import { IconClipboard, IconFile, IconGroup, IconLines, IconLock, IconSearch, IconStethoscope, IconUpload } from './Icons';
import { SAMPLE_KINDS, type SampleKind } from '../lib/samples';

interface Props {
  error: string | null;
  onFile: (file: File) => void;
  onText: (text: string, name: string) => void;
  onSample: (kind: SampleKind) => void;
}

const FEATURE_ICONS = [IconSearch, IconGroup, IconLines, IconStethoscope];

export function EmptyState({ error, onFile, onText, onSample }: Props) {
  const { t } = usePrefs();
  const h = t.home;
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onFile(file);
    e.target.value = '';
  };

  return (
    <>
      <header className="topbar">
        <Brand />
        <div className="topbar-end">
          <span className="hide-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-2)', marginRight: 6 }}>
            <IconLock size={15} stroke="var(--accent)" />{t.localOnly}
          </span>
          <TopControls />
        </div>
      </header>

      <main className="home">
        <div className="home-main">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <span className="kicker">{t.tagline}</span>
            <h1>{h.titleA}<br />{h.titleB}</h1>
            <p className="lead">{h.intro}</p>
          </div>

          <div className="drop">
            <IconFile size={48} stroke="var(--accent)" width={1.5} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 21, fontWeight: 600, color: 'var(--text-strong)' }}>{h.dropTitle}</span>
              <span style={{ fontSize: 14.5, color: 'var(--text-2)' }}>{h.dropHint}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
              <label className="btn btn-primary">
                <IconUpload width={2.2} />
                {h.choose}
                <input className="sr" type="file" onChange={pickFile} />
              </label>
              <button className="btn toggle" type="button" aria-pressed={showPaste} onClick={() => setShowPaste(!showPaste)}>
                <IconClipboard />
                {h.paste}
              </button>
            </div>
            {error && <span role="alert" className="alert" style={{ fontSize: 14 }}>{error}</span>}
          </div>

          {showPaste && (
            <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label htmlFor="paste" className="lbl">{h.pasteLabel}</label>
              <textarea id="paste" className="field" rows={8} autoFocus placeholder={h.pastePlaceholder} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" type="button" disabled={!pasteText.trim()} onClick={() => onText(pasteText, 'pasted.log')}>{h.analyse}</button>
                <button className="btn btn-ghost" type="button" onClick={() => setShowPaste(false)}>{h.cancel}</button>
              </div>
            </div>
          )}

          <p className="privacy"><IconLock size={18} stroke="var(--accent)" />{h.privacy}</p>
        </div>

        <div className="home-side">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span className="lbl">{h.samplesTitle}</span>
            <div className="samples">
              {SAMPLE_KINDS.map((k) => (
                <button key={k} className="btn sample" type="button" onClick={() => onSample(k)}>
                  <span className="t">{h.samples[k].label}</span>
                  <span className="s">{h.samples[k].sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span className="lbl">{h.formatsTitle}</span>
            <div className="tags">{h.formatTags.map((f) => <span key={f} className="tag">{f}</span>)}</div>
          </div>
        </div>

        <div className="features">
          {h.features.map((f, i) => {
            const Icon = FEATURE_ICONS[i];
            return (
              <div key={f.title} className="panel feature">
                <Icon size={22} stroke="var(--accent)" width={1.8} />
                <b>{f.title}</b>
                <span>{f.text}</span>
              </div>
            );
          })}
        </div>
      </main>
    </>
  );
}
