// Écran d'accueil : dépôt de fichier, texte collé, exemples et formats reconnus.

import { useState, type ChangeEvent } from 'react';
import { Brand } from './Brand';
import { IconClipboard, IconFile, IconGroup, IconLines, IconLock, IconSearch, IconUpload } from './Icons';
import { SAMPLES, type SampleKind } from '../lib/samples';

interface Props {
  error: string | null;
  onFile: (file: File) => void;
  onText: (text: string, name: string) => void;
  onSample: (kind: SampleKind) => void;
}

const FORMATS = ['Texte + niveaux', 'JSON lines', 'Docker · Caddy · pino', 'logfmt', 'syslog · journalctl', 'Nginx · Apache', 'IIS (W3C)', 'Windows .evtx', 'Observateur d’événements CSV · TXT · XML', 'PowerShell', '.gz'];

const FEATURES = [
  { Icon: IconSearch, title: 'Filtrer en un geste', text: 'Texte ou regex, niveaux, source, période glissée sur l’histogramme.' },
  { Icon: IconGroup, title: 'Voir l’essentiel', text: 'Les messages qui se répètent sont fusionnés, avec leur nombre d’occurrences et leur période.' },
  { Icon: IconLines, title: 'Remonter le fil', text: 'Depuis une erreur, affichez les lignes juste avant et après, sans filtre.' },
];

export function EmptyState({ error, onFile, onText, onSample }: Props) {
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
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#A7B3B8' }}>
          <IconLock size={15} stroke="#86D6A0" />Tout reste dans votre navigateur
        </span>
      </header>

      <main style={{ maxWidth: 940, margin: '0 auto', padding: '64px 24px 88px', display: 'flex', flexDirection: 'column', gap: 32 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <span className="mono" style={{ fontSize: 13, fontWeight: 500, color: '#86D6A0' }}>lecteur de logs · 100 % local</span>
          <h1 style={{ margin: 0, fontSize: 48, lineHeight: 1.06, fontWeight: 700, letterSpacing: '-0.03em', color: '#F1F5F6' }}>Vos logs,<br />enfin lisibles.</h1>
          <p style={{ margin: 0, maxWidth: 640, fontSize: 17, lineHeight: 1.6, color: '#A7B3B8' }}>
            logfern reconnaît le format tout seul, colore les niveaux, regroupe les répétitions et vous laisse filtrer par texte, niveau, source ou période. Fichiers texte, JSON, syslog, accès web et journaux Windows.
          </p>
        </div>

        <div className="drop">
          <IconFile size={46} stroke="#86D6A0" width={1.5} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 20, fontWeight: 600, color: '#F1F5F6' }}>Glissez un fichier de log ici</span>
            <span style={{ fontSize: 14, color: '#A7B3B8' }}>.log, .txt, .json, .csv, .xml, .evtx, .gz… n’importe quelle taille raisonnable</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
            <label className="btn btn-primary">
              <IconUpload width={2.2} />
              Choisir un fichier
              <input className="sr" type="file" onChange={pickFile} />
            </label>
            <button className="btn toggle" type="button" aria-pressed={showPaste} onClick={() => setShowPaste(!showPaste)}>
              <IconClipboard />
              Coller du texte
            </button>
          </div>
          {error && <span role="alert" style={{ fontSize: 14, color: '#FF948A' }}>{error}</span>}
        </div>

        {showPaste && (
          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label htmlFor="paste" className="lbl">Lignes de log à analyser</label>
            <textarea id="paste" className="field" rows={7} autoFocus placeholder="2026-11-27 10:12:03 ERROR [db] Connexion refusée…"
              value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" type="button" disabled={!pasteText.trim()} onClick={() => onText(pasteText, 'texte-collé.log')}>Analyser</button>
              <button className="btn btn-ghost" type="button" onClick={() => setShowPaste(false)}>Annuler</button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span className="lbl">Pas de fichier sous la main ? Essayez un exemple</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {SAMPLES.map((sp) => (
              <button key={sp.kind} className="btn sample" type="button" onClick={() => onSample(sp.kind)}>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#F1F5F6' }}>{sp.label}</span>
                <span style={{ fontSize: 12.5, fontWeight: 400, color: '#A7B3B8' }}>{sp.sub}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span className="lbl">Reconnus automatiquement</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {FORMATS.map((f) => <span key={f} className="tag">{f}</span>)}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {FEATURES.map(({ Icon, title, text }) => (
            <div key={title} className="panel" style={{ flex: '1 1 250px', padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Icon size={22} stroke="#86D6A0" width={1.8} />
              <span style={{ fontSize: 15, fontWeight: 600, color: '#F1F5F6' }}>{title}</span>
              <span style={{ fontSize: 13.5, lineHeight: 1.55, color: '#A7B3B8' }}>{text}</span>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
