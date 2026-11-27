// Lecteur : barre supérieure, recherche et filtres, histogramme, liste, panneau latéral (détail ou diagnostic).

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as RPointerEvent } from 'react';
import { usePrefs } from '../prefs';
import { Brand } from './Brand';
import { DetailPanel } from './DetailPanel';
import { DiagnosticPanel } from './Diagnosis';
import { DisplaySettings } from './DisplaySettings';
import { Histogram } from './Histogram';
import { TopControls } from './TopControls';
import {
  IconClock, IconClose, IconContext, IconCopy, IconDownload, IconFolder, IconGroup, IconNewest, IconSearch, IconSearchEmpty, IconSource, IconStethoscope, IconWrap,
} from './Icons';
import type { LoadedData, Notice } from '../lib/load';
import { highlight } from '../lib/parse';
import { displayMsg } from '../lib/display';
import { diagnose, diagnoseAll, type Issue } from '../lib/diagnose';
import { escapeRe, fmtAxis, fmtClock, fmtClockD, fmtDuration, fmtFull, fmtNum, fmtSize } from '../lib/format';
import { ALL_LEVELS, computeView, HIST_N } from '../lib/view';
import { LEVELS, LV_SHORT, PAGE, type Format, type LevelKey } from '../lib/types';
import type { Dict } from '../i18n/en';

interface Props {
  data: LoadedData;
  onOpenFile: (file: File) => void;
  onClose: () => void;
}

// ---------- Préférences mémorisées propres au lecteur ----------

const PREF_KEY = 'logfern.prefs';
type Prefs = { group?: boolean; newest?: boolean; wrap?: boolean; side?: number };
function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch { return {}; }
}
function savePref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...loadPrefs(), [k]: v })); } catch { /* stockage indisponible */ }
}

const NO_LEVELS: Record<LevelKey, boolean> = { fatal: false, error: false, warn: false, info: false, debug: false, trace: false, none: false };
const ONLY_ERRORS: Record<LevelKey, boolean> = { ...NO_LEVELS, fatal: true, error: true };
const ERRORS_AND_WARNS: Record<LevelKey, boolean> = { ...ONLY_ERRORS, warn: true };
const SEV_COLOR = { high: 'var(--sev-high)', medium: 'var(--sev-medium)', low: 'var(--sev-low)' };

const SIDE_MIN = 360;
const sideMax = () => Math.max(SIDE_MIN, Math.round(window.innerWidth * 0.7));

function noticeText(n: Notice, t: Dict): string {
  switch (n.code) {
    case 'truncated': return t.notices.truncated(fmtNum(n.max));
    case 'evtxTruncated': return t.notices.evtxTruncated(fmtNum(n.max));
    case 'evtxErrors': return t.notices.evtxErrors(fmtNum(n.count), n.count);
    case 'evtxTruncatedErrors': return t.notices.evtxTruncated(fmtNum(n.max)) + ' ' + t.notices.evtxErrors(fmtNum(n.count), n.count);
  }
}

interface Pill { key: string; label: string; value: string; aria: string; clear: () => void }

export function Viewer({ data, onOpenFile, onClose }: Props) {
  const { prefs: ui, t } = usePrefs();
  const L = ui.lang;
  const V = t.viewer;
  const E = data.entries;
  const total = E.length;
  const span = data.tMax - data.tMin;
  const prefs = useMemo(loadPrefs, []);

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [regex, setRegex] = useState(false);
  const [levels, setLevels] = useState(ALL_LEVELS);
  const [source, setSource] = useState('');
  const [range, setRange] = useState<{ t: [number, number]; idx: [number, number] } | null>(null);
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const [group, setGroup] = useState(!!prefs.group);
  const [newest, setNewest] = useState(!!prefs.newest);
  const [wrap, setWrap] = useState(!!prefs.wrap);
  const [limit, setLimit] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [contextId, setContextId] = useState<number | null>(null);
  const [contextSpan, setContextSpan] = useState(30);
  const [toast, setToast] = useState<string | null>(null);
  const [showDiag, setShowDiag] = useState(false);
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [issueId, setIssueId] = useState<string | null>(null);
  const [sideWidth, setSideWidth] = useState(() => Math.min(prefs.side ?? 560, sideMax()));
  const [resizing, setResizing] = useState(false);

  const searchEl = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const pendingScroll = useRef<number | null>(null);

  const say = (msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Diagnostic de tout le fichier, calculé après le premier affichage
  useEffect(() => {
    const id = window.setTimeout(() => setIssues(diagnoseAll(E)), 60);
    return () => clearTimeout(id);
  }, [E]);
  const issue = issueId && issues ? issues.find((i) => i.rule.id === issueId) ?? null : null;

  // Recherche différée pendant la frappe
  useEffect(() => {
    if (queryInput === query) return;
    const id = setTimeout(() => { setQuery(queryInput); setLimit(PAGE); setContextId(null); }, 160);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryInput]);

  const view = useMemo(
    () => computeView(E, data.tMin, data.tMax, { query, regex, levels, source, range: range ? range.t : null, group, newest, issue: issue ? issue.ids : null }),
    [E, data.tMin, data.tMax, query, regex, levels, source, range, group, newest, issue],
  );
  const inContext = contextId !== null;
  const filteredSet = useMemo(() => (inContext ? new Set(view.filtered.map((e) => e.id)) : null), [view, inContext]);

  // ---------- Actions ----------

  const resetPage = () => setLimit(PAGE);
  const setSearch = (value: string, isRegex: boolean) => {
    setQueryInput(value); setQuery(value); setRegex(isRegex); resetPage(); setContextId(null);
  };
  const clearQuery = () => { setQueryInput(''); setQuery(''); resetPage(); };
  const changeLevels = (lv: Record<LevelKey, boolean>) => { setLevels(lv); resetPage(); setContextId(null); };
  const resetFilters = () => {
    setQueryInput(''); setQuery(''); setSource(''); setRange(null); setLevels(ALL_LEVELS()); setIssueId(null); resetPage(); setContextId(null);
  };
  const togglePref = (k: 'group' | 'newest' | 'wrap', cur: boolean, set: (v: boolean) => void) => { set(!cur); savePref(k, !cur); resetPage(); };

  // Puces de niveau : tout est visible au départ ; un clic n'affiche que ce niveau,
  // les clics suivants en ajoutent ou en retirent ; plus aucun niveau = tout réafficher.
  const allLevels = LEVELS.every((l) => levels[l]);
  const clickLevel = (l: LevelKey) => {
    if (allLevels) return changeLevels({ ...NO_LEVELS, [l]: true });
    const next = { ...levels, [l]: !levels[l] };
    changeLevels(LEVELS.some((k) => next[k] && (data.lvTotals[k] || 0) > 0) ? next : ALL_LEVELS());
  };

  const applyRange = (a: number, b: number) => {
    setDrag(null);
    if (!(data.tMax > data.tMin)) return;
    if (range && range.idx[0] === a && range.idx[1] === b) { setRange(null); resetPage(); return; }
    const w = (data.tMax - data.tMin) / HIST_N;
    const t0 = data.tMin + a * w;
    const t1 = b === HIST_N - 1 ? data.tMax + 1 : data.tMin + (b + 1) * w;
    setRange({ t: [t0, t1], idx: [a, b] }); resetPage(); setSelectedId(null); setContextId(null);
  };

  const toggleContext = (id: number) => {
    pendingScroll.current = id;
    if (contextId === id) { setContextId(null); return; }
    setContextId(id); setContextSpan(30); setSelectedId(id);
  };

  const showIssue = (is: Issue) => {
    setIssueId(is.rule.id); setLevels(ALL_LEVELS()); resetPage(); setContextId(null); setSelectedId(null); setShowDiag(false);
    say(V.toast.issue(is.rule.title[L]));
  };

  const copy = (text: string, okMsg: string) => {
    if (!navigator.clipboard) { say(V.toast.copyUnavailable); return; }
    navigator.clipboard.writeText(text).then(() => say(okMsg), () => say(V.toast.copyRefused));
  };

  const allXml = view.filtered.length > 0 && view.filtered[0].format === 'windows' && view.filtered[0].raw.charAt(0) === '<';
  const exportFiltered = () => {
    const f = view.filtered;
    const lines = f.map((e) => e.raw).join('\n');
    const body = allXml ? '<?xml version="1.0" encoding="utf-8"?>\n<Events>\n' + lines + '\n</Events>\n' : lines + '\n';
    const url = URL.createObjectURL(new Blob([body], { type: (allXml ? 'application/xml' : 'text/plain') + ';charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = data.fileName.replace(/\.[^./]+$/, '') + V.exportSuffix + (allXml ? '.xml' : '.log');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(V.toast.exported(fmtNum(f.length), f.length));
  };

  // ---------- Panneau latéral redimensionnable ----------

  const startResize = (e: RPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = sideWidth;
    let w = w0;
    setResizing(true);
    const move = (ev: PointerEvent) => { w = Math.min(sideMax(), Math.max(SIDE_MIN, w0 + (x0 - ev.clientX))); setSideWidth(w); };
    const up = () => {
      setResizing(false); savePref('side', w);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const nudgeSide = (d: number) => {
    const w = Math.min(sideMax(), Math.max(SIDE_MIN, sideWidth + d));
    setSideWidth(w); savePref('side', w);
  };

  // ---------- Liste visible ----------

  const ctx = contextId !== null ? E[contextId] : null;
  let list = view.rows;
  let remaining = 0;
  if (ctx) list = E.slice(Math.max(0, ctx.id - contextSpan), Math.min(E.length, ctx.id + contextSpan + 1));
  else { remaining = view.rows.length - limit; list = view.rows.slice(0, limit); }
  const hasMore = remaining > 0;

  const move = (d: number) => {
    if (!list.length) return;
    const idx = selectedId === null ? -1 : list.findIndex((e) => e.id === selectedId);
    if (idx === list.length - 1 && d > 0 && hasMore) { setLimit(limit + PAGE); return; }
    const next = idx < 0 ? (d > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, idx + d));
    pendingScroll.current = list[next].id;
    setSelectedId(list[next].id);
    setShowDiag(false);
  };

  // Fait défiler jusqu'à la ligne ciblée après rendu
  useEffect(() => {
    if (pendingScroll.current === null) return;
    const el = document.getElementById('lf-row-' + pendingScroll.current);
    pendingScroll.current = null;
    if (el) { el.scrollIntoView({ block: 'nearest' }); el.focus({ preventScroll: true }); }
  });

  // Raccourcis clavier globaux (gestionnaire relu à chaque rendu via une ref)
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const tag = (target?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (e.key === 'Escape') {
      if (typing) {
        if (target?.id === 'q' && queryInput) { e.preventDefault(); clearQuery(); } else target?.blur();
        return;
      }
      if (showDiag) { e.preventDefault(); setShowDiag(false); return; }
      if (selectedId !== null) { e.preventDefault(); setSelectedId(null); return; }
      if (contextId !== null) { e.preventDefault(); setContextId(null); }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); searchEl.current?.focus(); return; }
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); move(1); return; }
    if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); move(-1); return; }
    if (e.key === 'c' && selectedId !== null) { e.preventDefault(); toggleContext(selectedId); }
  };
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const applyRangeRef = useRef(applyRange);
  applyRangeRef.current = applyRange;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    const onUp = () => {
      const d = dragRef.current;
      if (d) applyRangeRef.current(Math.min(d.a, d.b), Math.max(d.a, d.b));
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', onUp);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerup', onUp); };
  }, []);

  // ---------- Textes dérivés ----------

  const fmtKeys = (Object.keys(data.fmt) as Format[]).sort((a, b) => (data.fmt[b] || 0) - (data.fmt[a] || 0));
  const dom = fmtKeys[0];
  const domPct = Math.round(((data.fmt[dom] || 0) / total) * 100);
  const fmtText = data.kind ? t.kinds[data.kind] : domPct >= 85
    ? t.formats[dom]
    : t.mixed + fmtKeys.slice(0, 3).map((k) => t.formats[k] + ' ' + Math.round(((data.fmt[k] || 0) / total) * 100) + ' %').join(', ');
  const multiDay = span > 0 && (span > 86400000 || new Date(data.tMin).getDate() !== new Date(data.tMax).getDate());
  const nErr = (data.lvTotals.error || 0) + (data.lvTotals.fatal || 0);
  const nWarn = data.lvTotals.warn || 0;
  const nIssues = issues ? issues.filter((i) => i.rule.severity !== 'low').length : 0;

  const pills: Pill[] = [];
  if (queryInput) pills.push({ key: 'q', label: regex ? V.pill.regex : V.pill.text, value: queryInput, aria: V.removeSearch, clear: clearQuery });
  if (source) pills.push({ key: 's', label: V.pill.source, value: source, aria: V.removeSource, clear: () => { setSource(''); resetPage(); } });
  if (range) pills.push({ key: 'p', label: V.pill.period, value: fmtAxis(range.t[0], span) + ' → ' + fmtAxis(range.t[1], span), aria: V.removePeriod, clear: () => { setRange(null); resetPage(); } });
  if (!allLevels) pills.push({ key: 'l', label: V.pill.levels, value: LEVELS.filter((l) => levels[l] && (data.lvTotals[l] || 0) > 0).map((l) => t.levels[l]).join(', '), aria: V.removeLevels, clear: () => changeLevels(ALL_LEVELS()) });
  if (issue) pills.push({ key: 'i', label: V.pill.issue, value: issue.rule.title[L], aria: V.removeIssue, clear: () => { setIssueId(null); resetPage(); } });

  const shown = view.filtered.length;
  const resultText = (shown !== total ? fmtNum(shown) + ' / ' + V.entries(fmtNum(total), total) : V.entries(fmtNum(total), total)) + (group ? ' · ' + V.groups(fmtNum(view.rows.length)) : '');
  const hl = view.re ? new RegExp(view.re.source, 'gi') : null;
  const sel = selectedId !== null ? E[selectedId] : null;
  const sideOpen = showDiag || !!sel;

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onOpenFile(file);
    e.target.value = '';
  };

  return (
    <>
      <header className="topbar">
        <Brand />
        <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 16, borderLeft: '1px solid var(--border)' }}>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span className="mono" style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={data.fileName}>{data.fileName}</span>
            <span style={{ fontSize: 12.5, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {V.entries(fmtNum(total), total)} · {fmtSize(data.fileSize)} · {fmtText}
            </span>
          </div>
        </div>
        <div className="hide-sm" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {nErr > 0 && <button className="stat" type="button" onClick={() => changeLevels(ONLY_ERRORS)} title={V.onlyErrors}><span className="dot dot-error" />{V.errors(fmtNum(nErr), nErr)}</button>}
          {nWarn > 0 && <button className="stat" type="button" onClick={() => changeLevels(ERRORS_AND_WARNS)} title={V.errorsAndWarnings}><span className="dot dot-warn" />{V.warnings(fmtNum(nWarn), nWarn)}</button>}
          {span > 0 && <span className="stat stat-static"><IconClock size={13} width={2.2} />{V.over(fmtDuration(span))}</span>}
        </div>
        <div className="topbar-end">
          <button className={'btn toggle'} type="button" aria-pressed={showDiag} onClick={() => setShowDiag(!showDiag)} title={V.diagnoseTitle}>
            <IconStethoscope /><span className="wide">{V.diagnose}</span>
            {nIssues > 0 && <span className="lv lv-error" style={{ minWidth: 22 }}>{nIssues}</span>}
          </button>
          <label className="btn">
            <IconFolder />
            <span className="wide">{V.open}</span><span className="sr">{V.openAnother}</span>
            <input className="sr" type="file" onChange={pickFile} />
          </label>
          <TopControls />
          <button className="icon-btn" type="button" onClick={onClose} aria-label={V.closeFile} title={V.closeFile}><IconClose size={18} /></button>
        </div>
      </header>

      <div className="viewer">
        {data.notice && <div role="status" className="panel notice">{noticeText(data.notice, t)}</div>}

        <div className="toolbar">
          <div className="searchbox" style={{ flex: '1 1 340px', minWidth: 0 }}>
            <IconSearch size={18} />
            <label className="sr" htmlFor="q">{V.searchLabel}</label>
            <input id="q" ref={searchEl} className="bare mono" type="text" autoComplete="off" spellCheck={false}
              placeholder={regex ? V.regexPlaceholder : V.searchPlaceholder}
              value={queryInput} onChange={(e) => setQueryInput(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
            {queryInput && (
              <button className="mini" type="button" onClick={() => { clearQuery(); searchEl.current?.focus(); }} aria-label={V.clearSearch} title={V.clearSearch}>
                <IconClose size={14} width={2.4} />
              </button>
            )}
            <button className="mini" type="button" aria-pressed={regex} onClick={() => { setRegex(!regex); resetPage(); }} aria-label={V.regex} title={V.regex}>.*</button>
          </div>
          <div className="searchbox" style={{ flex: '0 1 230px', minWidth: 150 }}>
            <IconSource />
            <label className="sr" htmlFor="src">{V.sourceLabel}</label>
            <input id="src" className="bare mono" type="text" list="src-list" autoComplete="off" spellCheck={false} placeholder={V.sourcePlaceholder}
              value={source} onChange={(e) => { setSource(e.target.value); resetPage(); setContextId(null); }} style={{ flex: 1, minWidth: 0, fontSize: 13 }} />
            <datalist id="src-list">
              {data.sources.map((so) => <option key={so.value} value={so.value}>{so.value + ' (' + fmtNum(so.count) + ')'}</option>)}
            </datalist>
          </div>
          <div className="seg" role="group" aria-label={V.display}>
            <button className="sbtn" type="button" aria-pressed={group} onClick={() => togglePref('group', group, setGroup)} aria-label={V.groupTitle} title={V.groupTitle}>
              <IconGroup /><span className="wide">{V.group}</span>
            </button>
            <button className="sbtn" type="button" aria-pressed={newest} onClick={() => togglePref('newest', newest, setNewest)} aria-label={V.newestTitle} title={V.newestTitle}>
              <IconNewest /><span className="wide">{V.newest}</span>
            </button>
            <button className="sbtn" type="button" aria-pressed={wrap} onClick={() => togglePref('wrap', wrap, setWrap)} aria-label={V.wrapTitle} title={V.wrapTitle}>
              <IconWrap /><span className="wide">{V.wrap}</span>
            </button>
          </div>
          <div className="seg" role="group" aria-label={V.output}>
            <button className="sbtn" type="button" onClick={() => copy(view.filtered.map((e) => e.raw).join('\n'), V.toast.copied(fmtNum(view.filtered.length), view.filtered.length))} aria-label={V.copyTitle} title={V.copyTitle}>
              <IconCopy /><span className="wide">{V.copy}</span>
            </button>
            <button className="sbtn" type="button" onClick={exportFiltered} aria-label={V.exportTitle} title={V.exportTitle}>
              <IconDownload /><span className="wide">{V.export}</span>
            </button>
          </div>
          <DisplaySettings />
        </div>

        {view.err && <span role="alert" className="alert" style={{ fontSize: 13, flex: 'none' }}>{V.regexInvalid(view.err)}</span>}

        <div className="filters">
          {LEVELS.filter((l) => (data.lvTotals[l] || 0) > 0).map((l) => {
            const on = !allLevels && levels[l];
            return (
              <button key={l} className="chip" type="button" aria-pressed={on}
                title={allLevels ? V.chipOnly(t.levels[l]) : on ? V.chipRemove(t.levels[l]) : V.chipAdd(t.levels[l])}
                onClick={() => clickLevel(l)}>
                <span className={'dot dot-' + l} />{t.levels[l]}<span className="cnt">{fmtNum(view.counts[l])}</span>
              </button>
            );
          })}
          {pills.map((pl) => (
            <button key={pl.key} className="pill" type="button" onClick={pl.clear} aria-label={pl.aria} title={V.removeFilter}>
              {pl.label} <b>{pl.value}</b><IconClose size={14} width={2.4} />
            </button>
          ))}
          {pills.length > 1 && <button className="btn btn-ghost btn-sm" type="button" onClick={resetFilters}>{V.clearAll}</button>}
          <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--text-2)' }}>{resultText}</span>
        </div>

        {view.hist && (
          <Histogram hist={view.hist} tMin={data.tMin} tMax={data.tMax} rangeIdx={range ? range.idx : null} range={range ? range.t : null} drag={drag}
            onDown={(i) => setDrag({ a: i, b: i })}
            onEnter={(i) => { if (drag && drag.b !== i) setDrag({ a: drag.a, b: i }); }}
            onPick={(i) => applyRange(i, i)} />
        )}

        <div className="split">
          <section className="panel listpanel" aria-label={V.listAria}>
            {ctx && (
              <div className="ctxbar">
                <IconContext stroke="var(--accent)" />
                <span style={{ flex: '1 1 240px' }}>{V.context(ctx.n, fmtNum(list.length))}</span>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => { pendingScroll.current = ctx.id; setContextSpan(contextSpan + 60); }}>{V.widen}</button>
                <button className="btn btn-sm" type="button" onClick={() => { pendingScroll.current = ctx.id; setContextId(null); }}>{V.back}</button>
              </div>
            )}
            <div className={'list' + (wrap ? ' wrap' : '') + (multiDay ? ' multiday' : '') + (ui.lineNumbers ? '' : ' nolines')}>
              <div className="row head" aria-hidden="true">
                <span className="c-n">{V.cols.n}</span><span>{V.cols.time}</span><span>{V.cols.level}</span><span className="c-s">{V.cols.source}</span><span>{V.cols.message}</span>
              </div>
              {list.map((e) => {
                let msg = displayMsg(e, L);
                if (msg.length > 1500) msg = msg.slice(0, 1500) + '…';
                if (!wrap) msg = msg.replace(/\r?\n/g, ' ↵ ');
                const gi = !ctx && view.groupInfo ? view.groupInfo.get(e.id) : undefined;
                const rule = e.lv === 'fatal' || e.lv === 'error' || e.lv === 'warn' ? diagnose(e)[0] : undefined;
                let cls = 'row r-' + e.lv + (selectedId === e.id ? ' sel' : '');
                if (ctx) { if (e.id === ctx.id) cls += ' ctx-target'; else if (!filteredSet?.has(e.id)) cls += ' dim'; }
                return (
                  <button key={e.id} type="button" id={'lf-row-' + e.id} className={cls}
                    onClick={() => { setSelectedId(selectedId === e.id ? null : e.id); setShowDiag(false); }}
                    title={e.time !== null ? fmtFull(e.time, e.timeOnly) : V.noTime}>
                    <span className="c-n">{e.n}</span>
                    <span className="c-t">{e.time !== null ? (multiDay ? fmtClockD(e.time) : fmtClock(e.time)) : '—'}</span>
                    <span><span className={'lv lv-' + e.lv} aria-label={t.levels[e.lv]}>{LV_SHORT[e.lv]}</span></span>
                    <span className="c-s">{e.source || ''}</span>
                    <span className="c-m">
                      {rule && <span className="diag-dot" style={{ background: SEV_COLOR[rule.severity] }} title={rule.title[L]} />}
                      {gi && gi.count > 1 && <span className="gcount">×{fmtNum(gi.count)}</span>}
                      {highlight(msg, hl).map((sg, i) => (sg.hit ? <span key={i} className="hit">{sg.t}</span> : <span key={i}>{sg.t}</span>))}
                      {e.extra.length > 0 && <span className="xtra">{V.extraLines(e.extra.length)}</span>}
                    </span>
                  </button>
                );
              })}
              {list.length === 0 && (
                <div className="empty-list">
                  <IconSearchEmpty size={36} stroke="var(--faint)" width={1.6} />
                  <span style={{ fontSize: 15 }}>{V.noMatch}</span>
                  <button className="btn" type="button" onClick={resetFilters}>{V.clearAll}</button>
                </div>
              )}
              {hasMore && (
                <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}>
                  <button className="btn" type="button" onClick={() => setLimit(limit + PAGE * 2)}>{V.more(fmtNum(Math.min(PAGE * 2, remaining)), fmtNum(remaining))}</button>
                </div>
              )}
            </div>
            <div className="listfoot hide-sm">
              <span><kbd>↑</kbd> <kbd>↓</kbd> {V.keys.navigate}</span>
              <span><kbd>/</kbd> {V.keys.search}</span>
              <span><kbd>c</kbd> {V.keys.context}</span>
              <span><kbd>Esc</kbd> {V.keys.close}</span>
              <span style={{ marginLeft: 'auto' }}>
                {ctx ? '' : V.shown(fmtNum(Math.min(limit, view.rows.length)), view.rows.length > limit ? fmtNum(view.rows.length) : null)}
              </span>
            </div>
          </section>

          {sideOpen && (
            <>
              <button type="button" className={'resizer' + (resizing ? ' active' : '')} aria-label={t.detail.resize} title={t.detail.resize}
                onPointerDown={startResize}
                onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeSide(32); } if (e.key === 'ArrowRight') { e.preventDefault(); nudgeSide(-32); } }} />
              <button className="sheet-backdrop" type="button" aria-label={t.detail.close} onClick={() => { setShowDiag(false); setSelectedId(null); }} />
              <aside className="panel side" style={{ width: sideWidth }} aria-label={showDiag ? t.diag.overviewTitle : t.detail.aria}>
                {showDiag
                  ? <DiagnosticPanel issues={issues} activeId={issueId} onShow={showIssue} onClose={() => setShowDiag(false)} />
                  : sel && (
                    <DetailPanel
                      entry={sel}
                      group={!ctx && view.groupInfo ? view.groupInfo.get(sel.id) ?? null : null}
                      kind={data.kind}
                      onClose={() => setSelectedId(null)}
                      onPrev={() => move(-1)}
                      onNext={() => move(1)}
                      onContext={() => toggleContext(sel.id)}
                      onSource={() => { setSource(sel.source || ''); resetPage(); setContextId(null); say(V.toast.source(sel.source || '')); }}
                      onSimilar={() => { setSearch(escapeRe(sel.msg.slice(0, 120)).replace(/\d+/g, '\\d+'), true); say(V.toast.similar); }}
                      onCopy={() => copy(sel.raw, V.toast.entryCopied)}
                      onSearchValue={(v) => { setSearch(v, false); say(V.toast.search(v.length > 60 ? v.slice(0, 60) + '…' : v)); }}
                    />
                  )}
              </aside>
            </>
          )}
        </div>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
