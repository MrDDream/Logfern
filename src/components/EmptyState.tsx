// Écran d'accueil sur toute la largeur : présentation et zone de dépôt côte à côte,
// puis exemples, formats reconnus et fonctionnalités en bandes pleine largeur.

import { useState, type ChangeEvent } from 'react';
import { usePrefs } from '../prefs';
import { LogoMark } from './Brand';
import { TopControls } from './TopControls';
import { IconClipboard, IconFile, IconGroup, IconLines, IconLock, IconSearch, IconStethoscope, IconUpload } from './Icons';
import { SAMPLE_KINDS, type SampleKind } from '../lib/samples';

interface Props {
  error: string | null;
  onFiles: (files: File[]) => void;
  onText: (text: string, name: string) => void;
  onSample: (kind: SampleKind) => void;
}

const FEATURE_ICONS = [IconSearch, IconGroup, IconLines, IconStethoscope];

export function EmptyState({ error, onFiles, onText, onSample }: Props) {
  const { t } = usePrefs();
  const h = t.home;
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const pickFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length) onFiles(files);
    e.target.value = '';
  };

  return (
    <>
      <header className="topbar home-topbar">
        <div className="topbar-end">
          <span className="hide-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-2)', marginRight: 6 }}>
            <IconLock size={15} stroke="var(--accent)" />{t.localOnly}
          </span>
          <TopControls />
        </div>
      </header>

      <main className="home">
        <section className="hero">
          <div className="hero-text">
            <div className="hero-brand">
              <LogoMark size={56} />
              <span className="mono"><span style={{ color: 'var(--text-strong)' }}>log</span><span style={{ color: 'var(--accent)' }}>fern</span></span>
            </div>
            <span className="kicker">{t.tagline}</span>
            <h1>{h.titleA}<br />{h.titleB}</h1>
            <p className="lead">{h.intro}</p>
            <p className="privacy"><IconLock size={18} stroke="var(--accent)" />{h.privacy}</p>
          </div>

          <div className="hero-drop">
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
                  <input className="sr" type="file" multiple onChange={pickFiles} />
                </label>
                <button className="btn toggle" type="button" aria-pressed={showPaste} onClick={() => setShowPaste(!showPaste)}>
                  <IconClipboard />
                  {h.paste}
                </button>
              </div>
              {error && <span role="alert" className="alert" style={{ fontSize: 14, whiteSpace: 'pre-line' }}>{error}</span>}
            </div>

            {showPaste && (
              <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <label htmlFor="paste" className="lbl">{h.pasteLabel}</label>
                <textarea id="paste" className="field" rows={7} autoFocus placeholder={h.pastePlaceholder} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary" type="button" disabled={!pasteText.trim()} onClick={() => onText(pasteText, 'pasted.log')}>{h.analyse}</button>
                  <button className="btn btn-ghost" type="button" onClick={() => setShowPaste(false)}>{h.cancel}</button>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="band">
          <span className="lbl">{h.samplesTitle}</span>
          <div className="samples">
            {SAMPLE_KINDS.map((k) => (
              <button key={k} className="btn sample" type="button" onClick={() => onSample(k)}>
                <span className="t">{h.samples[k].label}</span>
                <span className="s">{h.samples[k].sub}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="band">
          <span className="lbl">{h.formatsTitle}</span>
          <div className="tags">{h.formatTags.map((f) => <span key={f} className="tag">{f}</span>)}</div>
        </section>

        <section className="features">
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
        </section>
      </main>
    </>
  );
}
