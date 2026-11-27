// Lecteur d'un fichier : assemble la barre d'outils, les filtres, la frise, la liste et le panneau latéral
// (détail d'une entrée, diagnostic ou statistiques).

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePrefs } from '../prefs';
import { DetailPanel } from './DetailPanel';
import { DiagnosticPanel } from './Diagnosis';
import { DisplaySettings } from './DisplaySettings';
import { FilterBar } from './FilterBar';
import { FormatDialog } from './FormatDialog';
import { Histogram, type PinMark } from './Histogram';
import { PrintReport } from './PrintReport';
import type { RuleDraft } from './CustomRules';
import { IconChart, IconStethoscope } from './Icons';
import { LogList } from './LogList';
import { StatsPanel } from './Stats';
import { Toolbar, type DisplayToggles, type ExportFormat } from './Toolbar';
import { useFilters } from './useFilters';
import { useSidePanel } from './useSidePanel';
import { useViewerKeys } from './useViewerKeys';
import { loadViewerPrefs, saveViewerPref } from './viewerPrefs';
import { applyFormat } from '../lib/customFormat';
import { searchableMessage, type Issue } from '../lib/diagnose';
import { baseName, download } from '../lib/download';
import { exportFile } from '../lib/export';
import { dayKey, escapeRe, fmtNum, parseTimeInput } from '../lib/format';
import { findIncidents } from '../lib/incidents';
import type { LoadedData, Notice } from '../lib/load';
import { collectKeys, quote } from '../lib/query';
import type { ViewerState } from '../lib/recent';
import { buildReport } from '../lib/report';
import { PAGE } from '../lib/types';
import { computeView } from '../lib/view';
import { winEventLabel } from '../lib/winEvents';
import type { Dict } from '../i18n/en';

interface Props {
  data: LoadedData;
  /** Diagnostic de tout le fichier, calculé en arrière-plan. */
  issues: Promise<Issue[]>;
  /** Faux pour les onglets en arrière-plan : ils gardent leur état mais ignorent le clavier. */
  active: boolean;
  /** Emplacement de l'en-tête commun où ce lecteur place ses boutons quand il est actif. */
  actionsEl: HTMLElement | null;
  /** Filtres à rétablir à l'ouverture (fichier récent). */
  initial?: ViewerState;
  /** Appelé quand les filtres changent, pour les mémoriser avec le fichier. */
  onState?: (s: ViewerState) => void;
  /** Suivi en direct : état et bascule (absents si le fichier ne peut pas être relu). */
  live?: boolean;
  onToggleLive?: () => void;
  /** Remplace les données de l'onglet (format personnalisé). */
  onReplaceData: (d: LoadedData) => void;
}

function noticeText(n: Notice, t: Dict): string {
  switch (n.code) {
    case 'truncated': return t.notices.truncated(fmtNum(n.max));
    case 'evtxTruncated': return t.notices.evtxTruncated(fmtNum(n.max));
    case 'evtxErrors': return t.notices.evtxErrors(fmtNum(n.count), n.count);
    case 'merged': return t.notices.merged(n.files);
    case 'evtxTruncatedErrors': return t.notices.evtxTruncated(fmtNum(n.max)) + ' ' + t.notices.evtxErrors(fmtNum(n.count), n.count);
  }
}

const short = (v: string) => (v.length > 60 ? v.slice(0, 60) + '…' : v);
/** Expression qui retrouve les messages de même forme (les nombres varient). */
const similar = (msg: string) => escapeRe(msg.slice(0, 120)).replace(/\d+/g, '\\d+');

export function Viewer({ data, issues: issuesJob, active, actionsEl, initial, onState, live, onToggleLive, onReplaceData }: Props) {
  const { prefs: ui, t } = usePrefs();
  const L = ui.lang;
  const V = t.viewer;
  const E = data.entries;
  const total = E.length;
  const span = data.tMax - data.tMin;
  const multiDay = span > 0 && (span > 86400000 || dayKey(data.tMin) !== dayKey(data.tMax));
  const stored = useMemo(() => loadViewerPrefs(), []);

  const f = useFilters(data, initial, onState);
  const [display, setDisplay] = useState<DisplayToggles>({ group: !!stored.group, newest: !!stored.newest, wrap: !!stored.wrap });
  const [histOpen, setHistOpen] = useState(stored.hist !== false);
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [contextSpan, setContextSpan] = useState(30);
  const [toast, setToast] = useState<string | null>(null);
  // Panneau latéral global (diagnostic ou statistiques) ; sinon le détail de l'entrée sélectionnée
  const [panel, setPanel] = useState<'diag' | 'stats' | null>(null);
  const showDiag = panel === 'diag';
  const showStats = panel === 'stats';
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [formatOpen, setFormatOpen] = useState(false);
  // Rapport imprimable : un numéro par demande, pour relancer l'impression si la précédente n'a pas signalé sa fin
  const [printing, setPrinting] = useState(0);
  const [ruleDraft, setRuleDraft] = useState<RuleDraft | null>(null);
  const below = ui.detailPos === 'bottom';
  const side = useSidePanel(below);
  const searchEl = useRef<HTMLInputElement>(null);
  const pendingScroll = useRef<number | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const say = (msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Diagnostic de tout le fichier : arrive après le premier affichage
  useEffect(() => {
    let alive = true;
    issuesJob.then((r) => { if (alive) setIssues(r); });
    return () => { alive = false; };
  }, [issuesJob]);
  const issue = f.issueId && issues ? issues.find((i) => i.rule.id === f.issueId) ?? null : null;
  const nIssues = issues ? issues.filter((i) => i.rule.severity !== 'low').length : 0;

  // Champs présents dans le fichier, pour la syntaxe de recherche `champ:valeur`
  const keys = useMemo(() => collectKeys(E), [E]);
  const { group, newest, wrap } = display;
  const view = useMemo(
    () => computeView(E, f.hMin, f.hMax, { query: f.query, regex: f.regex, levels: f.levels, source: f.source, range: f.period, group, newest, issue: issue ? issue.ids : null, lang: L, keys, pins: f.onlyPins ? f.pins : null, follow: f.follow, when: f.when, eventIds: f.eventIds.size ? f.eventIds : null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [E, f.hMin, f.hMax, f.query, f.regex, f.levels, f.source, f.period, group, newest, issue, L, keys, f.pins, f.onlyPins, f.follow, f.when, f.eventIds, ui.tz],
  );

  const shown = view.filtered.length;

  // ---------- Liste affichée ----------

  const ctx = f.contextId !== null ? E[f.contextId] : null;
  const ctxList = useMemo(
    () => (f.contextId === null ? null : E.slice(Math.max(0, f.contextId - contextSpan), Math.min(E.length, f.contextId + contextSpan + 1))),
    [E, f.contextId, contextSpan],
  );
  const full = ctxList ?? view.rows;
  const sel = selectedId !== null ? E[selectedId] : null;

  /** Sélectionne une ligne de la liste par son rang, en la rendant visible. */
  const selectAt = (idx: number) => {
    if (idx >= f.limit) f.setLimit(idx + PAGE);
    pendingScroll.current = full[idx].id;
    setSelectedId(full[idx].id);
    setPanel(null);
  };
  const move = (d: number) => {
    if (!full.length) return;
    const idx = selectedId === null ? -1 : full.findIndex((e) => e.id === selectedId);
    selectAt(idx < 0 ? (d > 0 ? 0 : full.length - 1) : Math.max(0, Math.min(full.length - 1, idx + d)));
  };
  /** Sélectionne la première entrée à partir de l'heure saisie. */
  const gotoTime = (value: string) => {
    const target = parseTimeInput(value, data.tMin);
    if (target === null) { say(V.toast.badTime); return; }
    const idx = full.findIndex((e) => e.time !== null && (newest && !ctx ? e.time <= target : e.time >= target));
    if (idx < 0) { say(V.toast.noTime); return; }
    selectAt(idx);
  };
  const toggleContext = (id: number) => {
    pendingScroll.current = id;
    if (f.contextId === id) { f.setContextId(null); return; }
    f.setContextId(id); setContextSpan(30); setSelectedId(id);
  };
  /** Montre une entrée dans son contexte, quels que soient les filtres (depuis les statistiques). */
  const openEntry = (id: number) => { pendingScroll.current = id; f.setContextId(id); setContextSpan(30); setSelectedId(id); setPanel(null); };
  /** Sélectionne une entrée : dans la liste si les filtres la laissent passer, sinon dans son contexte. */
  const showEntry = (id: number) => { const idx = full.findIndex((e) => e.id === id); if (idx >= 0) selectAt(idx); else openEntry(id); };
  const togglePin = (id: number) => say(f.togglePin(id) ? V.toast.pinned : V.toast.unpinned);
  const applyRange = (a: number, b: number) => { setDrag(null); if (f.selectRange(a, b)) setSelectedId(null); };
  const toggleDisplay = (k: keyof DisplayToggles) => { setDisplay({ ...display, [k]: !display[k] }); saveViewerPref(k, !display[k]); f.setLimit(PAGE); };

  // ---------- Copie, export, rapport ----------

  const copy = (text: string, okMsg: string) => {
    if (!navigator.clipboard) { say(V.toast.copyUnavailable); return; }
    navigator.clipboard.writeText(text).then(() => say(okMsg), () => say(V.toast.copyRefused));
  };
  const exportFiltered = (format: ExportFormat) => {
    const file = exportFile(format, view.filtered, baseName(data.fileName) + V.exportSuffix);
    download(file.name, file.body, file.type);
    say(V.toast.exported(fmtNum(shown), shown));
  };
  // Rafales d'erreurs : repérées sur la frise, détaillées dans le diagnostic et le rapport
  const incidents = useMemo(() => findIncidents(E, data.tMin, data.tMax), [E, data.tMin, data.tMax]);
  const pinMarks = useMemo<PinMark[]>(() => [...f.notes.entries()].filter(([id]) => E[id]?.time !== null && E[id] !== undefined).map(([id, note]) => ({ id, time: E[id].time!, n: E[id].n, note })), [f.notes, E]);
  const pinnedEntries = () => [...f.notes.entries()].sort((x, y) => x[0] - y[0]).filter(([id]) => E[id]).map(([id, note]) => ({ entry: E[id], note }));
  /** Rapport en Markdown ; les lignes épinglées y figurent dans l'ordre du fichier, avec leur note. */
  const report = () => buildReport(data, issues ?? [], incidents, pinnedEntries(), L, t);

  // ---------- Clavier et souris ----------

  useViewerKeys(active, searchEl, {
    escape: () => {
      if (panel) { setPanel(null); return true; }
      if (selectedId !== null) { setSelectedId(null); return true; }
      if (f.contextId !== null) { f.setContextId(null); return true; }
      return false;
    },
    clearSearch: () => { if (!f.queryInput) return false; f.clearQuery(); return true; },
    move,
    context: () => { if (selectedId !== null) toggleContext(selectedId); },
    pin: () => { if (selectedId !== null) togglePin(selectedId); },
    // Fin d'un glisser sur la frise, où que le bouton soit relâché
    pointerUp: () => { if (drag) applyRange(Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)); },
  });

  const resultText = (shown !== total ? fmtNum(shown) + ' / ' + V.entries(fmtNum(total), total) : V.entries(fmtNum(total), total)) + (group ? ' · ' + V.groups(fmtNum(view.rows.length)) : '');
  const searchSimilar = (msg: string) => { f.setSearch(similar(msg), true); say(V.toast.similar); };

  return (
    <>
      {/* Boutons propres à ce fichier, placés dans l'en-tête commun (rendu une seule fois par App) */}
      {active && actionsEl && createPortal(
        <>
          <button className="btn toggle" type="button" aria-pressed={showStats} onClick={() => setPanel(showStats ? null : 'stats')} title={t.stats.buttonTitle} aria-label={t.stats.button}>
            <IconChart /><span className="wide">{t.stats.button}</span>
          </button>
          <button className="btn toggle" type="button" aria-pressed={showDiag} onClick={() => setPanel(showDiag ? null : 'diag')} title={V.diagnoseTitle}>
            <IconStethoscope /><span className="wide">{V.diagnose}</span>
            {nIssues > 0 && <span className="lv lv-error" style={{ minWidth: 22 }}>{nIssues}</span>}
          </button>
        </>,
        actionsEl,
      )}

      <div className="viewer">
        {data.notice && <div role="status" className="panel notice">{noticeText(data.notice, t)}</div>}

        <Toolbar data={data} f={f} keys={keys} searchRef={searchEl}
          display={display} onDisplay={toggleDisplay}
          onCopy={() => copy(view.filtered.map((e) => e.raw).join('\n'), V.toast.copied(fmtNum(shown), shown))}
          onExport={exportFiltered}
          onSavedApplied={(name) => say(t.saved.applied(name))}
          settings={<DisplaySettings onCustomFormat={data.merged ? undefined : () => setFormatOpen(true)} live={live} onToggleLive={onToggleLive} />} />

        {view.slow && <span role="alert" className="alert" style={{ fontSize: 13, flex: 'none' }}>{V.regexSlow}</span>}
        {view.err && <span role="alert" className="alert" style={{ fontSize: 13, flex: 'none' }}>{V.regexInvalid(view.err)}</span>}

        <FilterBar data={data} f={f} counts={view.counts} issue={issue} multiDay={multiDay} resultText={resultText} onGoto={gotoTime} />

        {view.hist && (
          <Histogram hist={view.hist} tMin={f.hMin} tMax={f.hMax} rangeIdx={f.range ? f.range.idx : null} drag={drag}
            open={histOpen} onToggle={() => { setHistOpen(!histOpen); saveViewerPref('hist', !histOpen); }}
            onDown={(i) => setDrag({ a: i, b: i })}
            onEnter={(i) => { if (drag && drag.b !== i) setDrag({ a: drag.a, b: i }); }}
            onPick={(i) => applyRange(i, i)}
            incidents={incidents} pins={pinMarks}
            onIncident={(inc) => { f.zoomTo([inc.start - 1000, inc.end + 1000]); setSelectedId(null); }}
            onPin={showEntry} />
        )}

        <div className={below ? 'split below' : 'split'}>
          <LogList data={data} view={view} full={full} ctx={ctx} f={f} wrap={wrap} newest={newest} multiDay={multiDay} live={!!live}
            selectedId={selectedId} scrollRef={pendingScroll}
            onSelect={(id) => { setSelectedId(selectedId === id ? null : id); setPanel(null); }}
            onWiden={() => { pendingScroll.current = ctx!.id; setContextSpan(contextSpan + 60); }}
            onBack={() => { pendingScroll.current = ctx!.id; f.setContextId(null); }} />

          {(panel || sel) && (
            <>
              <button type="button" className={'resizer' + (side.resizing ? ' active' : '')} aria-label={t.detail.resize} title={t.detail.resize}
                onPointerDown={side.startResize} onKeyDown={side.onKeyDown} />
              <button className="sheet-backdrop" type="button" aria-label={t.detail.close} onClick={() => { setPanel(null); setSelectedId(null); }} />
              <aside className="panel side" style={side.style} aria-label={showDiag ? t.diag.overviewTitle : showStats ? t.stats.title : t.detail.aria}>
                {showDiag
                  ? <DiagnosticPanel issues={issues} activeId={f.issueId} onClose={() => { setPanel(null); setRuleDraft(null); }}
                    onShow={(is) => { f.showIssue(is.rule.id); setSelectedId(null); setPanel(null); say(V.toast.issue(is.rule.title[L])); }}
                    onCopyReport={() => copy(report(), t.report.copied)}
                    onDownloadReport={() => download(baseName(data.fileName) + t.report.suffix + '.md', report(), 'text/markdown')}
                    onPrintReport={() => setPrinting(printing + 1)}
                    ruleDraft={ruleDraft} onRuleSaved={(title) => { setRuleDraft(null); say(t.rules.saved(title)); }}
                    incidents={incidents}
                    onShowPeriod={(inc) => { f.zoomTo([inc.start - 1000, inc.end + 1000]); setSelectedId(null); setPanel(null); }} />
                  : showStats
                    ? <StatsPanel data={data} filtered={view.filtered} keys={keys} period={f.period} tMin={f.hMin} tMax={f.hMax} onClose={() => setPanel(null)}
                      act={{
                        pick: (r) => {
                          if (r.term) f.addTerm(r.term);
                          else if (r.sample) f.setSearch(similar(r.sample.msg), true);
                          say(V.toast.search(short(r.value)));
                        },
                        similar: (e) => searchSimilar(e.msg),
                        follow: (id) => { f.setFollow(id); setPanel(null); },
                        events: (ids, term) => { f.setEventIds(new Set(ids)); f.setSearch(term ?? '', false); setSelectedId(null); say(V.toast.eventId(ids.join(', '))); },
                        open: openEntry,
                      }} />
                    : sel && (
                    <DetailPanel
                      entry={sel}
                      group={!ctx && view.groupInfo ? view.groupInfo.get(sel.id) ?? null : null}
                      kind={data.kind}
                      onClose={() => setSelectedId(null)}
                      onPrev={() => move(-1)}
                      onNext={() => move(1)}
                      onContext={() => toggleContext(sel.id)}
                      onSource={() => { f.setSource(sel.source || ''); say(V.toast.source(sel.source || '')); }}
                      onSimilar={() => searchSimilar(sel.msg)}
                      onCopy={() => copy(sel.raw, V.toast.entryCopied)}
                      onSearchValue={(v) => { f.setSearch(quote(v), false); say(V.toast.search(short(v))); }}
                      onExcludeValue={(v) => { f.addTerm('-' + quote(v)); say(V.toast.excluded(short(v))); }}
                      onExcludeSource={() => { f.addTerm('-source:' + quote(sel.source || '')); setSelectedId(null); say(V.toast.excluded(sel.source || '')); }}
                      pinned={f.pins.has(sel.id)}
                      note={f.notes.get(sel.id) ?? ''}
                      onNote={(text) => f.setNote(sel.id, text)}
                      onPin={() => togglePin(sel.id)}
                      onFollow={(id) => f.setFollow(id)}
                      onEventId={(id) => { f.setEventIds(new Set([id])); say(V.toast.eventId(id)); }}
                      onCreateRule={() => {
                        // Windows : la règle porte sur l'ID d'événement ; ailleurs, sur le début du message
                        setRuleDraft(sel.win ? { eventId: sel.win.id, title: winEventLabel(sel.win.id, sel.win.provider, L) || 'Event ' + sel.win.id } : { pattern: searchableMessage(sel).slice(0, 80) });
                        setPanel('diag');
                      }}
                    />
                  )}
              </aside>
            </>
          )}
        </div>
      </div>

      {formatOpen && (
        <FormatDialog entries={E} onClose={() => setFormatOpen(false)}
          onApply={(re) => {
            const next = applyFormat(data, re);
            setFormatOpen(false);
            f.reset();
            onReplaceData(next);
            say(t.format.applied(fmtNum(next.entries.filter((e) => e.time !== null || e.level !== null).length)));
          }} />
      )}
      {printing > 0 && <PrintReport key={printing} data={data} issues={issues ?? []} incidents={incidents} pinned={pinnedEntries()} onDone={() => setPrinting(0)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
