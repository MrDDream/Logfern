// Racine : chargement des fichiers (sélecteur, glisser-déposer, texte collé, exemples).

import { useEffect, useRef, useState } from 'react';
import { EmptyState } from './components/EmptyState';
import { IconDownload } from './components/Icons';
import { Viewer } from './components/Viewer';
import { loadFile, loadText, type LoadedData } from './lib/load';
import { makeSample, type SampleKind } from './lib/samples';

export default function App() {
  const [data, setData] = useState<LoadedData | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const busy = useRef(false);

  const run = async (job: (progress: (t: string) => void) => Promise<LoadedData>) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const d = await job(setLoading);
      setData(d);
      setVersion((v) => v + 1); // remet à zéro les filtres du lecteur
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
      setLoading(null);
    }
  };

  const openFile = (file: File) => run((p) => loadFile(file, p));
  const openText = (text: string, name: string) => run((p) => loadText(text, name, text.length, p));
  const openSample = (kind: SampleKind) => {
    const s = makeSample(kind);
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
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error, data]);

  return (
    <div className={data ? 'app app-viewer' : 'app'}>
      {data
        ? <Viewer key={version} data={data} onOpenFile={openFile} onClose={() => { setData(null); setError(null); }} />
        : <EmptyState error={error} onFile={openFile} onText={openText} onSample={openSample} />}

      {data && error && <div className="toast" role="alert">{error}</div>}

      {loading && (
        <div role="status" style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(13, 16, 18, 0.82)' }}>
          <div className="panel" style={{ padding: '24px 28px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 12px 40px rgba(0, 0, 0, 0.45)' }}>
            <div className="spin" aria-hidden="true" />
            <span style={{ fontSize: 15, color: '#E7EDEF' }}>{loading}</span>
          </div>
        </div>
      )}

      {dragging && (
        <div aria-hidden="true" style={{ position: 'fixed', inset: 12, zIndex: 50, pointerEvents: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, border: '2px dashed #86D6A0', borderRadius: 20, background: 'rgba(13, 16, 18, 0.88)' }}>
          <IconDownload size={44} stroke="#86D6A0" width={1.6} />
          <span style={{ fontSize: 22, fontWeight: 600, color: '#F1F5F6' }}>Relâchez pour ouvrir le fichier</span>
        </div>
      )}
    </div>
  );
}
