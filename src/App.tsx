// Racine : chargement des fichiers (sélecteur, glisser-déposer, texte collé, exemples)
// avec indicateur de progression, puis affichage du lecteur.

import { useEffect, useRef, useState } from 'react';
import { usePrefs } from './prefs';
import { EmptyState } from './components/EmptyState';
import { IconDownload } from './components/Icons';
import { Viewer } from './components/Viewer';
import { Tabs, type Tab } from './components/Tabs';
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
  // Fichiers ouverts, un onglet chacun ; `keys` évite de rouvrir deux fois le même fichier
  const [tabs, setTabs] = useState<(Tab & { key: string })[]>([]);
  const [activeId, setActiveId] = useState(0);
  const nextId = useRef(1);
  const data = tabs.find((x) => x.id === activeId)?.data ?? null;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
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

  /** Charge une série de fichiers l'un après l'autre ; chacun ouvre un onglet. */
  const run = async (jobs: { key: string; load: (p: Progress) => Promise<LoadedData> }[]) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      for (const job of jobs) {
        const existing = tabsRef.current.find((x) => x.key === job.key);
        if (existing) { setActiveId(existing.id); continue; }
        lastPct.current = -1;
        try {
          const d = await job.load(progress);
          const id = nextId.current++;
          tabsRef.current = [...tabsRef.current, { id, key: job.key, data: d }];
          setTabs(tabsRef.current);
          setActiveId(id);
        } catch (e) {
          setError(e);
        }
      }
    } finally {
      busy.current = false;
      setStep(null);
    }
  };
  const openFiles = (files: File[]) => run(files.map((f) => ({ key: f.name + '|' + f.size + '|' + f.lastModified, load: (p: Progress) => loadFile(f, p) })));
  const openText = (text: string, name: string) => run([{ key: 'text|' + nextId.current + '|' + Date.now(), load: (p) => loadText(text, name, text.length, p) }]);
  const closeTab = (id: number) => {
    const i = tabs.findIndex((x) => x.id === id);
    const rest = tabs.filter((x) => x.id !== id);
    tabsRef.current = rest;
    setTabs(rest);
    if (id === activeId && rest.length) setActiveId(rest[Math.min(i, rest.length - 1)].id);
    if (!rest.length) setError(null);
  };
  const openSample = (kind: SampleKind) => {
    const s = makeSample(kind, prefs.lang);
    openText(s.text, s.name);
  };

  // Glisser-déposer sur toute la fenêtre
  const openFilesRef = useRef(openFiles);
  openFilesRef.current = openFiles;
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
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) openFilesRef.current(files);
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
      {tabs.map((tab) => (
        <div key={tab.id} className="tabpane" hidden={tab.id !== activeId}>
          <Viewer data={tab.data} active={tab.id === activeId}
            tabBar={<Tabs tabs={tabs} activeId={activeId} onSelect={setActiveId} onClose={closeTab} onOpen={openFiles} />} />
        </div>
      ))}
      {!data && <EmptyState error={error ? errorText(error, t) : null} onFiles={openFiles} onText={openText} onSample={openSample} />}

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
