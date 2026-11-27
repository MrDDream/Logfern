// Racine : chargement des fichiers (sélecteur, glisser-déposer, texte collé, exemples)
// avec indicateur de progression, puis affichage du lecteur.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrefs } from './prefs';
import { EmptyState } from './components/EmptyState';
import { IconDownload } from './components/Icons';
import { Viewer } from './components/Viewer';
import { MERGED_TAB, Tabs, type Tab } from './components/Tabs';
import { mergeData } from './lib/merge';
import { unzip } from './lib/zip';
import { diagnoseAll, type Issue } from './lib/diagnose';
import { LoadError, type Progress, type ProgressStep } from './lib/load';
import { openFile, openText as loadTextJob, type LoadResult } from './lib/loadClient';
import { fmtSize } from './lib/format';
import { makeSample, type SampleKind } from './lib/samples';
import type { Dict } from './i18n/en';

/** Au-delà de cette taille, on demande confirmation avant d'ouvrir le fichier. */
const BIG_FILE = 300 * 1024 * 1024;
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
  // Vue fusionnée : construite à la première ouverture de l'onglet « Tous les fichiers »,
  // reconstruite quand la liste des fichiers change
  const [mergedOpened, setMergedOpened] = useState(false);
  const merged = useMemo(() => {
    if (!mergedOpened || tabs.length < 2) return null;
    const data = mergeData(tabs.map((x) => x.data), t.tabs.allName);
    const issues = new Promise<Issue[]>((resolve) => setTimeout(() => resolve(diagnoseAll(data.entries)), 60));
    return { data, issues, key: tabs.map((x) => x.id).join('-') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, mergedOpened]);
  const selectTab = (id: number) => { if (id === MERGED_TAB) setMergedOpened(true); setActiveId(id); };
  const data = activeId === MERGED_TAB ? merged?.data ?? null : tabs.find((x) => x.id === activeId)?.data ?? null;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [step, setStep] = useState<ProgressStep | null>(null);
  const [errors, setErrors] = useState<unknown[]>([]);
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
  const run = async (jobs: { key: string; load: (p: Progress) => Promise<LoadResult> }[]) => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (const job of jobs) {
        const existing = tabsRef.current.find((x) => x.key === job.key);
        if (existing) { setActiveId(existing.id); continue; }
        lastPct.current = -1;
        try {
          const res = await job.load(progress);
          const id = nextId.current++;
          tabsRef.current = [...tabsRef.current, { id, key: job.key, data: res.data, issues: res.issues }];
          setTabs(tabsRef.current);
          setActiveId(id);
        } catch (e) {
          setErrors((prev) => [...prev, e]);
        }
      }
    } finally {
      busy.current = false;
      setStep(null);
    }
  };
  const [pendingBig, setPendingBig] = useState<File[] | null>(null);
  /** Remplace chaque archive .zip par les fichiers qu'elle contient. */
  const expandZips = async (files: File[]): Promise<File[]> => {
    const out: File[] = [];
    for (const f of files) {
      if (!/\.zip$/i.test(f.name)) { out.push(f); continue; }
      try {
        setStep({ code: 'reading', file: f.name, size: f.size, pct: null });
        const inner = await unzip(await f.arrayBuffer());
        if (!inner.length) throw new Error('empty');
        for (const z of inner) out.push(new File([z.data], f.name.replace(/\.zip$/i, '') + '/' + z.name, { lastModified: f.lastModified }));
      } catch (e) {
        setErrors((prev) => [...prev, new LoadError('zip', f.name, e instanceof Error ? e.message : '')]);
      } finally {
        setStep(null);
      }
    }
    return out;
  };
  const loadFiles = async (list: File[]) => {
    const files = list.some((f) => /\.zip$/i.test(f.name)) ? await expandZips(list) : list;
    return runJobs(files);
  };
  const runJobs = (files: File[]) => run(files.map((f) => ({ key: f.name + '|' + f.size + '|' + f.lastModified, load: (p: Progress) => openFile(f, p) })));
  const openFiles = (files: File[]) => {
    setErrors([]);
    if (files.some((f) => f.size > BIG_FILE)) setPendingBig(files);
    else loadFiles(files);
  };
  const openText = (text: string, name: string) => { setErrors([]); return run([{ key: 'text|' + nextId.current + '|' + Date.now(), load: (p) => loadTextJob(text, name, text.length, p) }]); };
  const closeTab = (id: number) => {
    const i = tabs.findIndex((x) => x.id === id);
    const rest = tabs.filter((x) => x.id !== id);
    tabsRef.current = rest;
    setTabs(rest);
    if (rest.length && (id === activeId || (activeId === MERGED_TAB && rest.length < 2))) setActiveId(rest[Math.min(i, rest.length - 1)].id);
    if (rest.length < 2) setMergedOpened(false);
    if (!rest.length) setErrors([]);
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
    if (!errors.length || !data) return;
    const id = setTimeout(() => setErrors([]), 4000 + 2000 * errors.length);
    return () => clearTimeout(id);
  }, [errors, data]);
  const errorMsg = errors.length ? errors.map((e) => errorText(e, t)).join('\n') : null;

  const showBar = !!step && step.size >= BAR_THRESHOLD;
  const pct = step?.pct ?? null;

  return (
    <div className={data ? 'app app-viewer' : 'app'}>
      {tabs.map((tab) => (
        <div key={tab.id} className="tabpane" hidden={tab.id !== activeId}>
          <Viewer data={tab.data} issues={tab.issues} active={tab.id === activeId}
            tabBar={<Tabs tabs={tabs} activeId={activeId} onSelect={selectTab} onClose={closeTab} onOpen={openFiles} />} />
        </div>
      ))}
      {merged && (
        <div key={merged.key} className="tabpane" hidden={activeId !== MERGED_TAB}>
          <Viewer data={merged.data} issues={merged.issues} active={activeId === MERGED_TAB}
            tabBar={<Tabs tabs={tabs} activeId={activeId} onSelect={selectTab} onClose={closeTab} onOpen={openFiles} />} />
        </div>
      )}
      {!data && <EmptyState error={errorMsg} onFiles={openFiles} onText={openText} onSample={openSample} />}

      {data && errorMsg && <div className="toast" role="alert" style={{ whiteSpace: 'pre-line' }}>{errorMsg}</div>}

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

      {pendingBig && (
        <div role="dialog" aria-modal="true" aria-labelledby="big-title" style={{ position: 'fixed', inset: 0, zIndex: 65, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--overlay)' }}>
          <div className="panel" style={{ width: 'min(520px, calc(100% - 32px))', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--shadow)' }}>
            <b id="big-title" style={{ fontSize: 17, color: 'var(--text-strong)' }}>{t.home.bigTitle(pendingBig.filter((f) => f.size > BIG_FILE).length)}</b>
            <p style={{ margin: 0, lineHeight: 1.55 }}>{t.home.bigText(pendingBig.filter((f) => f.size > BIG_FILE).map((f) => f.name + ' (' + fmtSize(f.size) + ')').join(', '))}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button className="btn btn-primary" type="button" autoFocus onClick={() => { const f = pendingBig; setPendingBig(null); loadFiles(f); }}>{t.home.bigOpen}</button>
              <button className="btn" type="button" onClick={() => { const f = pendingBig.filter((x) => x.size <= BIG_FILE); setPendingBig(null); if (f.length) loadFiles(f); }}>{t.home.bigSkip}</button>
            </div>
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
