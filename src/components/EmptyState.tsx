// Écran d'accueil sur toute la largeur : présentation et zone de dépôt côte à côte,
// puis exemples, formats reconnus et fonctionnalités en bandes pleine largeur.

import { useState, type ChangeEvent } from 'react';
import { usePrefs } from '../prefs';
import { LogoMark } from './Brand';
import { TopControls } from './TopControls';
import { IconChart, IconClipboard, IconFile, IconFolder, IconGroup, IconLines, IconLock, IconSearch, IconShield, IconStethoscope, IconUpload } from './Icons';
import { SAMPLE_KINDS, type SampleKind } from '../lib/samples';
import type { RecentFile } from '../lib/recent';
import { fmtSize } from '../lib/format';

interface Props {
  error: string | null;
  onFiles: (files: File[]) => void;
  onText: (text: string, name: string) => void;
  onSample: (kind: SampleKind) => void;
  /** Ouvre le sélecteur de fichiers natif, quand le navigateur sait rouvrir un fichier plus tard. */
  onPick?: () => void;
  /** Ouvre tous les journaux d'un dossier (navigateurs qui le permettent). */
  onPickFolder?: () => void;
  recent: RecentFile[];
  onOpenRecent: (r: RecentFile) => void;
  onClearRecent: () => void;
}

// Une icône par encart de `home.features`, dans le même ordre
const FEATURE_ICONS = [IconSearch, IconGroup, IconLines, IconStethoscope, IconChart, IconShield];

export function EmptyState({ error, onFiles, onText, onSample, onPick, onPickFolder, recent, onOpenRecent, onClearRecent }: Props) {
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
                  <input className="sr" type="file" multiple onChange={pickFiles} onClick={(e) => { if (onPick) { e.preventDefault(); onPick(); } }} />
                </label>
                {onPickFolder && <button className="btn" type="button" onClick={onPickFolder}><IconFolder />{h.folder}</button>}
                <button className="btn toggle" type="button" aria-pressed={showPaste} onClick={() => setShowPaste(!showPaste)}>
                  <IconClipboard />
                  {h.paste}
                </button>
              </div>
              <span className="muted hide-sm" style={{ fontSize: 12.5 }}>{h.pasteTip}</span>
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

        {recent.length > 0 && (
          <section className="band" aria-label={h.recent}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
              <span className="lbl">{h.recent}</span>
              <span className="muted" style={{ fontSize: 12.5 }}>{h.recentHint}</span>
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={onClearRecent}>{h.recentClear}</button>
            </div>
            <div className="samples">
              {recent.map((r) => (
                <button key={r.key} className="btn sample" type="button" onClick={() => onOpenRecent(r)}>
                  <span className="t mono" style={{ fontSize: 13.5, wordBreak: 'break-all' }}>{r.name}</span>
                  <span className="s">{fmtSize(r.size)}{r.state?.query ? ' · ' + r.state.query : ''}</span>
                </button>
              ))}
            </div>
          </section>
        )}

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
