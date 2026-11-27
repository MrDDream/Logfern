// Racine : chargement des fichiers (sélecteur, glisser-déposer, texte collé, exemples)
// avec indicateur de progression, puis affichage du lecteur.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrefs } from './prefs';
import { Brand } from './components/Brand';
import { EmptyState } from './components/EmptyState';
import { TopControls } from './components/TopControls';
import { HelpDialog, Tour, WhatsNewDialog } from './components/Help';
import { APP_VERSION, markNewsSeen, pendingNews, RELEASES, type Release } from './whatsnew';
import { IconHelp } from './components/Icons';
import { IconDownload } from './components/Icons';
import { Viewer } from './components/Viewer';
import { MERGED_TAB, Tabs, type Tab } from './components/Tabs';
import { mergeData, mergeIssues } from './lib/merge';
import { unzip } from './lib/zip';
import { addRecent, canPick, canPickFolder, clearRecent, droppedFiles, fileKey, listRecent, pickFiles, pickFolder, readRecent, saveState, type RecentFile, type ViewerState } from './lib/recent';
import { applyFormat, compileFormat, matchRate } from './lib/customFormat';
import { diagnoseAll, type Issue } from './lib/diagnose';
import { savedActions, useSaved } from './saved';
import type { LoadedData } from './lib/load';
import { LoadError, type Progress, type ProgressStep } from './lib/load';
import { openFile, openText as loadTextJob, type LoadResult } from './lib/loadClient';
import { fmtSize } from './lib/format';
import { makeSample, type SampleKind } from './lib/samples';
import type { Dict } from './i18n/en';

/**
 * Un fichier peut être suivi en direct s'il est relisible (poignée) et susceptible de grossir :
 * ni export Windows, ni archive, ni fichier compressé.
 */
const canFollow = (tab: Tab) => !!tab.handle && (tab.data.kind === null || tab.data.kind === 'csv') && !/\.(gz|zip|evtx|bz2|xz|7z)$/i.test(tab.data.fileName);
/** Taille maximale d'un fichier suivi en direct (il est relu en entier à chaque changement). */
const LIVE_MAX = 100 * 1024 * 1024;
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
    const m = mergeData(tabs.map((x) => x.data), t.tabs.allName);
    // Le diagnostic réunit ceux des fichiers, déjà calculés en arrière-plan
    const issues = Promise.all(tabs.map((x) => x.issues)).then((lists) => mergeIssues(lists, m));
    return { data: m.data, issues, key: tabs.map((x) => x.id).join('-') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, mergedOpened]);
  const selectTab = (id: number) => { if (id === MERGED_TAB) setMergedOpened(true); setActiveId(id); };
  const data = activeId === MERGED_TAB ? merged?.data ?? null : tabs.find((x) => x.id === activeId)?.data ?? null;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null);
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

  // Fichiers récents (navigateurs qui savent rouvrir un fichier) : poignée d'accès et filtres mémorisés
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const extras = useRef(new WeakMap<File, { handle?: FileSystemFileHandle; state?: ViewerState }>());
  const refreshRecent = () => { listRecent().then(setRecent); };
  useEffect(refreshRecent, []);
  // Aide (touche « ? ») et visite guidée, proposée une seule fois
  const [helpOpen, setHelpOpen] = useState(false);
  const [touring, setTouring] = useState(false);
  const [tourSeen, setTourSeen] = useState(() => { try { return localStorage.getItem('logfern.tour') === 'done'; } catch { return true; } });
  const endTour = () => { setTouring(false); setTourSeen(true); try { localStorage.setItem('logfern.tour', 'done'); } catch { /* stockage indisponible */ } };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = ((e.target as HTMLElement | null)?.tagName || '').toLowerCase();
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || tag === 'input' || tag === 'textarea' || tag === 'select') return;
      e.preventDefault();
      setHelpOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Nouveautés : annoncées par un bandeau après une mise à jour, consultables depuis l'aide
  const [news, setNews] = useState<Release[]>(pendingNews);
  const [newsOpen, setNewsOpen] = useState<Release[] | null>(null);
  const dismissNews = () => { markNewsSeen(); setNews([]); };
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    const on = () => setUpdateReady(true);
    window.addEventListener('logfern:update', on);
    return () => window.removeEventListener('logfern:update', on);
  }, []);

  /** Diagnostic recalculé côté page, après l'affichage (données remplacées sans passer par le worker). */
  const laterIssues = (d: LoadedData) => new Promise<Issue[]>((resolve) => setTimeout(() => resolve(diagnoseAll(d.entries)), 60));
  /**
   * Fichier lu comme du texte sans date ni niveau : si un format enregistré par l'utilisateur
   * reconnaît la plupart de ses lignes, il est appliqué d'office.
   */
  const withSavedFormat = (res: LoadResult): LoadResult => {
    const d = res.data;
    const plain = d.kind === null && (d.fmt.text || 0) >= d.entries.length * 0.9 && !(d.tMax > d.tMin);
    if (!plain) return res;
    for (const f of savedActions.get().formats) {
      const c = compileFormat(f.pattern);
      if ('re' in c && matchRate(c.re, d.entries) >= 0.8) {
        const data = applyFormat(d, c.re);
        setFormatNote(t.format.auto(f.name));
        return { data, issues: laterIssues(data) };
      }
    }
    return res;
  };
  const [formatNote, setFormatNote] = useState<string | null>(null);
  useEffect(() => {
    if (!formatNote) return;
    const id = setTimeout(() => setFormatNote(null), 5000);
    return () => clearTimeout(id);
  }, [formatNote]);
  const replaceData = (id: number, d: LoadedData) => {
    tabsRef.current = tabsRef.current.map((x) => (x.id === id ? { ...x, data: d, issues: laterIssues(d) } : x));
    setTabs(tabsRef.current);
  };

  // Suivi en direct : les onglets suivis sont relus quand leur fichier change sur le disque
  const [live, setLive] = useState<ReadonlySet<number>>(() => new Set());
  const toggleLive = (id: number) => { const next = new Set(live); if (next.has(id)) next.delete(id); else next.add(id); setLive(next); };
  const reloading = useRef(false);
  useEffect(() => {
    if (!live.size) return;
    const timer = setInterval(async () => {
      if (reloading.current || busy.current) return;
      reloading.current = true;
      try {
        for (const tab of tabsRef.current) {
          if (!live.has(tab.id) || !tab.handle) continue;
          const file = await tab.handle.getFile();
          if (fileKey(file) === tab.key) continue;
          if (file.size > LIVE_MAX) {
            setLive((prev) => { const next = new Set(prev); next.delete(tab.id); return next; });
            setErrors([new Error(t.viewer.liveOff(LIVE_MAX / 1048576))]);
            continue;
          }
          const res = withSavedFormat(await openFile(file, () => {}));
          tabsRef.current = tabsRef.current.map((x) => (x.id === tab.id ? { ...x, key: fileKey(file), data: res.data, issues: res.issues } : x));
          setTabs(tabsRef.current);
        }
      } catch { /* fichier momentanément illisible (en cours d'écriture) : on réessaiera */ } finally {
        reloading.current = false;
      }
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  /** Charge une série de fichiers l'un après l'autre ; chacun ouvre un onglet. */
  const run = async (jobs: { key: string; file?: File; load: (p: Progress) => Promise<LoadResult> }[]) => {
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
          const extra = job.file ? extras.current.get(job.file) : undefined;
          const loaded = withSavedFormat(res);
          tabsRef.current = [...tabsRef.current, { id, key: job.key, data: loaded.data, issues: loaded.issues, initial: extra?.state, persist: !!extra?.handle, handle: extra?.handle }];
          if (job.file && extra?.handle) addRecent(job.file, extra.handle, extra.state).then(refreshRecent);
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
  const runJobs = (files: File[]) => run(files.map((f) => ({ key: fileKey(f), file: f, load: (p: Progress) => openFile(f, p) })));
  const openFiles = (files: File[]) => {
    setErrors([]);
    if (files.some((f) => f.size > BIG_FILE)) setPendingBig(files);
    else loadFiles(files);
  };
  /** Ouvre des fichiers accompagnés de leur poignée d'accès (sélecteur natif, dépôt, « Ouvrir avec », récents). */
  const openWithHandles = (list: { file: File; handle?: FileSystemFileHandle; state?: ViewerState }[]) => {
    for (const x of list) if (x.handle || x.state) extras.current.set(x.file, { handle: x.handle, state: x.state });
    openFiles(list.map((x) => x.file));
  };
  const pick = canPick() ? () => { pickFiles().then((picked) => { if (picked.length) openWithHandles(picked); }); } : undefined;
  const openFolder = canPickFolder() ? () => {
    pickFolder().then((picked) => {
      if (picked === null) return;
      if (!picked.length) setErrors([new Error(t.home.folderEmpty)]);
      else openWithHandles(picked);
    });
  } : undefined;
  const openRecent = async (r: RecentFile) => {
    const file = await readRecent(r);
    if (!file) { setErrors([new Error(t.home.recentDenied(r.name))]); return; }
    openWithHandles([{ file, handle: r.handle, state: r.state }]);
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

  // Règles de diagnostic personnelles modifiées : le diagnostic des fichiers ouverts est recalculé
  const rules = useSaved().rules;
  const firstRules = useRef(true);
  useEffect(() => {
    if (firstRules.current) { firstRules.current = false; return; }
    tabsRef.current = tabsRef.current.map((x) => ({ ...x, issues: laterIssues(x.data) }));
    setTabs(tabsRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules]);

  // Coller sur la page d'accueil : le texte ou les fichiers du presse-papiers sont ouverts directement
  const textRef = useRef(t);
  textRef.current = t;
  const pasteRef = useRef({ openFiles, openText });
  pasteRef.current = { openFiles, openText };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = (el?.tagName || '').toLowerCase();
      if (tabsRef.current.length || busy.current || tag === 'input' || tag === 'textarea' || el?.isContentEditable) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (files.length) { e.preventDefault(); pasteRef.current.openFiles(files); }
      else if (text.trim()) { e.preventDefault(); pasteRef.current.openText(text, 'pasted.log'); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // Glisser-déposer sur toute la fenêtre
  const openHandlesRef = useRef(openWithHandles);
  openHandlesRef.current = openWithHandles;
  // « Ouvrir avec logfern » (application installée) : les fichiers arrivent par la file de lancement
  useEffect(() => {
    const lq = (window as Window & { launchQueue?: { setConsumer: (c: (p: { files?: FileSystemFileHandle[] }) => void) => void } }).launchQueue;
    lq?.setConsumer(async (params) => {
      if (!params.files?.length) return;
      const list = await Promise.all(params.files.map(async (handle) => ({ file: await handle.getFile(), handle })));
      openHandlesRef.current(list);
    });
  }, []);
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
      // Fichiers et dossiers déposés ; les accès doivent être demandés pendant l'événement
      droppedFiles(e.dataTransfer).then((list) => {
        if (list.length) openHandlesRef.current(list);
        else setErrors([new Error(textRef.current.home.folderEmpty)]);
      });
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

  // Changement de fichier : retour en haut de page (sur petit écran, la page d'accueil peut avoir défilé)
  useEffect(() => { window.scrollTo?.(0, 0); }, [activeId, tabs.length]);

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
      {tabs.length > 0 && (
        <header className="topbar">
          <Brand />
          <Tabs tabs={tabs} activeId={activeId} live={live} onSelect={selectTab} onClose={closeTab} onOpen={openFiles} onPick={pick} />
          <div className="topbar-end">
            {/* Le lecteur actif y place ses boutons (statistiques, diagnostic) */}
            <div className="viewer-actions" ref={setActionsEl} />
            <button type="button" className="icon-btn" aria-label={t.help.button} title={t.help.button} onClick={() => setHelpOpen(true)}><IconHelp size={19} /></button>
            <TopControls />
          </div>
        </header>
      )}
      {news.length > 0 && (
        <div className="tour-invite" role="status">
          <span>{t.news.banner(APP_VERSION)}</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { setNewsOpen(news); dismissNews(); }}>{t.news.see}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={dismissNews}>{t.news.dismiss}</button>
        </div>
      )}
      {tabs.length > 0 && !tourSeen && !touring && (
        <div className="tour-invite" role="status">
          <span>{t.help.invite}</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setTouring(true)}>{t.help.inviteStart}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={endTour}>{t.help.inviteNo}</button>
        </div>
      )}
      {tabs.map((tab) => (
        <div key={tab.id} className="tabpane" hidden={tab.id !== activeId}>
          <Viewer data={tab.data} issues={tab.issues} active={tab.id === activeId} actionsEl={actionsEl} initial={tab.initial}
            onState={tab.persist ? (st) => { saveState(tab.key, st); } : undefined}
            live={live.has(tab.id)} onToggleLive={canFollow(tab) ? () => toggleLive(tab.id) : undefined}
            onReplaceData={(d) => replaceData(tab.id, d)} />
        </div>
      ))}
      {merged && (
        <div key={merged.key} className="tabpane" hidden={activeId !== MERGED_TAB}>
          <Viewer data={merged.data} issues={merged.issues} active={activeId === MERGED_TAB} actionsEl={actionsEl} onReplaceData={() => {}} />
        </div>
      )}
      {!data && <EmptyState error={errorMsg} onFiles={openFiles} onText={openText} onSample={openSample} onPick={pick} onPickFolder={openFolder}
        recent={recent} onOpenRecent={openRecent} onClearRecent={() => { clearRecent().then(refreshRecent); }} />}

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

      {formatNote && <div className="toast" role="status">{formatNote}</div>}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} onTour={tabs.length > 0 ? () => { setHelpOpen(false); setTouring(true); } : null}
        onNews={() => { setHelpOpen(false); setNewsOpen(RELEASES); }} />}
      {newsOpen && <WhatsNewDialog releases={newsOpen} onClose={() => setNewsOpen(null)} />}
      {touring && tabs.length > 0 && <Tour onEnd={endTour} />}

      {updateReady && (
        <div className="toast update" role="status">
          {t.home.updateReady}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>{t.home.reload}</button>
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
