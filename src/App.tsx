// Racine : chargement des fichiers (sélecteur, glisser-déposer, texte collé, exemples)
// avec indicateur de progression, puis affichage du lecteur.

import { useEffect, useRef, useState } from 'react';
import { usePrefs } from './prefs';
import { EmptyState } from './components/EmptyState';
import { IconDownload } from './components/Icons';
import { Viewer } from './components/Viewer';
import { LoadError, loadFile, loadText, type LoadedData, type Progress, type ProgressStep } from './lib/load';
import { fmtSize } from './lib/format';
import { makeSample, type SampleKind } from './lib/samples';
import type { Dict } from './i18n/en';

/** Au-delà de cette taille, une barre de progression accompagne le chargement. */
const BAR_THRESHOLD = 1024 * 1024;

function errorText(err: unknown, t: Dict): string {
  if (err instanceof LoadError) return t.loadErrors[err.code](err.file, err.detail);
  return err instanceof Error ? err.message : String(err);
}

function stepText(s: ProgressStep, t: Dict): string {
  if (s.code === 'reading') return t.progress.reading(s.file);
  if (s.code === 'analysing') return t.progress.analysing(fmtSize(s.size));
  return t.progress.decodingEvtx(fmtSize(s.size));
}

export default function App() {
  const { prefs, t } = usePrefs();
  const [data, setData] = useState<LoadedData | null>(null);
  const [version, setVersion] = useState(0);
  const [step, setStep] = useState<ProgressStep | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const busy = useRef(false);
  const lastPct = useRef(-1);

  // Mise à jour de la progression limitée aux changements d'au moins 1 %
  const progress: Progress = (s) => {
    const pct = s.pct === null ? -1 : Math.floor(s.pct * 100);
    if (pct === lastPct.current && step?.code === s.code) return;
    lastPct.current = pct;
    setStep(s);
  };

  const run = async (job: (p: Progress) => Promise<LoadedData>) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    lastPct.current = -1;
    try {
      const d = await job(progress);
      setData(d);
      setVersion((v) => v + 1); // remet à zéro les filtres du lecteur
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
      setStep(null);
    }
  };

  const openFile = (file: File) => run((p) => loadFile(file, p));
  const openText = (text: string, name: string) => run((p) => loadText(text, name, text.length, p));
  const openSample = (kind: SampleKind) => {
    const s = makeSample(kind, prefs.lang);
    openText(s.text, s.name);
  };

  // Glisser-déposer sur toute la fenêtre
  const openFileRef = useRef(openFile);
  openFileRef.current = openFile;
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current++;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const onLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) openFileRef.current(file);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // Erreur pendant qu'un fichier est déjà ouvert : affichée en toast quelques secondes
  useEffect(() => {
    if (!error || !data) return;
    const id = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(id);
  }, [error, data]);

  const showBar = !!step && step.size >= BAR_THRESHOLD;
  const pct = step?.pct ?? null;

  return (
    <div className={data ? 'app app-viewer' : 'app'}>
      {data
        ? <Viewer key={version} data={data} onOpenFile={openFile} onClose={() => { setData(null); setError(null); }} />
        : <EmptyState error={error ? errorText(error, t) : null} onFile={openFile} onText={openText} onSample={openSample} />}

      {data && !!error && <div className="toast" role="alert">{errorText(error, t)}</div>}

      {step && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--overlay)' }}>
          <div className="panel" style={{ width: 'min(460px, calc(100% - 32px))', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16, boxShadow: 'var(--shadow)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="spin" aria-hidden="true" />
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{stepText(step, t)}</span>
              {showBar && pct !== null && <span className="mono" style={{ fontSize: 14, color: 'var(--text-2)' }}>{Math.floor(pct * 100)} %</span>}
            </div>
            {showBar && (
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct === null ? undefined : Math.floor(pct * 100)} aria-label={stepText(step, t)}>
                <div className={pct === null ? 'progress-bar indeterminate' : 'progress-bar'} style={pct === null ? undefined : { width: Math.max(2, pct * 100) + '%' }} />
              </div>
            )}
          </div>
        </div>
      )}

      {dragging && (
        <div aria-hidden="true" style={{ position: 'fixed', inset: 12, zIndex: 50, pointerEvents: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, border: '2px dashed var(--accent)', borderRadius: 20, background: 'var(--overlay)' }}>
          <IconDownload size={44} stroke="var(--accent)" width={1.6} />
          <span style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-strong)' }}>{t.home.dropRelease}</span>
        </div>
      )}
    </div>
  );
}
