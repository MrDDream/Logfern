// Lecteur : barre supérieure, recherche et filtres, histogramme, liste, panneau latéral (détail ou diagnostic).

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { usePrefs } from '../prefs';
import { DetailPanel } from './DetailPanel';
import { DiagnosticPanel } from './Diagnosis';
import { DisplaySettings } from './DisplaySettings';
import { Histogram } from './Histogram';
import { useVirtual } from './useVirtual';
import { usePopover } from './usePopover';
import {
  IconChart, IconClock, IconClose, IconContext, IconCopy, IconDownload, IconGroup, IconHelp, IconHistory, IconNewest, IconPin, IconRoute, IconSearch, IconSearchEmpty, IconSource, IconStethoscope, IconWrap,
} from './Icons';
import type { LoadedData, Notice } from '../lib/load';
import { highlight } from '../lib/parse';
import { displayMsg } from '../lib/display';
import { diagnose, type Issue } from '../lib/diagnose';
import { dayKey, escapeRe, fmtClockOfDay, fmtDay, parseClock, parseDay, toDateInput, fmtAxis, fmtClock, fmtClockD, fmtDelta, fmtDuration, fmtFull, fmtNum, parseTimeInput, toTimeInput } from '../lib/format';
import { collectKeys, quote } from '../lib/query';
import { suggest, type Suggestion } from '../lib/suggest';
import { toCsv, toJson } from '../lib/export';
import { savedActions, useSaved } from '../saved';
import type { ViewerState } from '../lib/recent';
import { SavedPanel } from './SavedPanel';
import { NO_WHEN, WhenFilter, type WhenInput } from './WhenFilter';
import { EventIdFilter, type EventIdOption } from './EventIdFilter';
import { winEventLabel } from '../lib/winEvents';
import { computeStats } from '../lib/stats';
import { buildReport } from '../lib/report';
import { findIncidents, newInPeriod, rareMessages } from '../lib/incidents';
import { buildSessions } from '../lib/sessions';
import { compareFiles, comparePeriods } from '../lib/series';
import { FieldChart } from './FieldChart';
import { FormatDialog } from './FormatDialog';
import { applyFormat } from '../lib/customFormat';
import { StatsPanel } from './Stats';
import { ALL_LEVELS, computeView, HIST_N } from '../lib/view';
import { LEVELS, LV_SHORT, PAGE, type LevelKey } from '../lib/types';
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

// ---------- Préférences mémorisées propres au lecteur ----------

const PREF_KEY = 'logfern.prefs';
type Prefs = { group?: boolean; newest?: boolean; wrap?: boolean; side?: number; sideH?: number; srcW?: number; hist?: boolean };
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
const SEV_COLOR = { high: 'var(--sev-high)', medium: 'var(--sev-medium)', low: 'var(--sev-low)' };

const SIDE_MIN = 360;
const SIDE_MIN_H = 180;
const sideMax = () => Math.max(SIDE_MIN, Math.round(window.innerWidth * 0.7));

function noticeText(n: Notice, t: Dict): string {
  switch (n.code) {
    case 'truncated': return t.notices.truncated(fmtNum(n.max));
    case 'evtxTruncated': return t.notices.evtxTruncated(fmtNum(n.max));
    case 'evtxErrors': return t.notices.evtxErrors(fmtNum(n.count), n.count);
    case 'merged': return t.notices.merged(n.files);
    case 'evtxTruncatedErrors': return t.notices.evtxTruncated(fmtNum(n.max)) + ' ' + t.notices.evtxErrors(fmtNum(n.count), n.count);
  }
}

/** Propose un texte en téléchargement (fichier créé dans le navigateur). */
function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Pill { key: string; label: string; value: string; aria: string; clear: () => void }

export function Viewer({ data, issues: issuesJob, active, actionsEl, initial, onState, live, onToggleLive, onReplaceData }: Props) {
  const { prefs: ui, t } = usePrefs();
  const L = ui.lang;
  const V = t.viewer;
  const E = data.entries;
  const total = E.length;
  const span = data.tMax - data.tMin;
  const prefs = useMemo(() => loadPrefs(), []);
  const multiDay = span > 0 && (span > 86400000 || dayKey(data.tMin) !== dayKey(data.tMax));

  const [queryInput, setQueryInput] = useState(initial?.query ?? '');
  const [query, setQuery] = useState(initial?.query ?? '');
  const [regex, setRegex] = useState(initial?.regex ?? false);
  const [levels, setLevels] = useState(() => ({ ...ALL_LEVELS(), ...initial?.levels }));
  const [source, setSource] = useState(initial?.source ?? '');
  const [range, setRange] = useState<{ t: [number, number]; idx: [number, number] } | null>(null);
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  // Zoom de l'histogramme : la période zoomée sert aussi de filtre
  const [zoom, setZoom] = useState<[number, number] | null>(initial?.period ?? null);
  const [histOpen, setHistOpen] = useState(prefs.hist !== false);
  const hMin = zoom ? zoom[0] : data.tMin;
  const hMax = zoom ? zoom[1] : data.tMax;
  /** Période filtrée : sélection sur l'histogramme, sinon période zoomée. */
  const period = range ? range.t : zoom;
  const [group, setGroup] = useState(!!prefs.group);
  const [newest, setNewest] = useState(!!prefs.newest);
  const [wrap, setWrap] = useState(!!prefs.wrap);
  const [limit, setLimit] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [contextId, setContextId] = useState<number | null>(null);
  const [contextSpan, setContextSpan] = useState(30);
  const [toast, setToast] = useState<string | null>(null);
  // Panneau latéral global (diagnostic ou statistiques) ; sinon le détail de l'entrée sélectionnée
  const [panel, setPanel] = useState<'diag' | 'stats' | null>(null);
  const showDiag = panel === 'diag';
  const showStats = panel === 'stats';
  const setShowDiag = (v: boolean) => setPanel(v ? 'diag' : null);
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [issueId, setIssueId] = useState<string | null>(null);
  const [sideWidth, setSideWidth] = useState(() => Math.min(prefs.side ?? 560, sideMax()));
  const [sideHeight, setSideHeight] = useState(() => Math.min(prefs.sideH ?? 340, Math.round(window.innerHeight * 0.7)));
  const [srcW, setSrcW] = useState(prefs.srcW ?? 210);
  const [resizing, setResizing] = useState(false);
  // Lignes épinglées, chacune avec une note facultative
  const [notes, setNotes] = useState<ReadonlyMap<number, string>>(() => new Map(initial?.pins));
  const pins = useMemo<ReadonlySet<number>>(() => new Set(notes.keys()), [notes]);
  const [onlyPins, setOnlyPins] = useState(false);
  // Identifiant suivi de ligne en ligne (requête, session, LogonId…)
  const [follow, setFollow] = useState<string | null>(null);
  // Filtre par ID d'événement (journaux Windows) : ID présents, les plus fréquents d'abord
  const [eventIds, setEventIds] = useState<ReadonlySet<string>>(() => new Set(initial?.eventIds));
  const eventOptions = useMemo<EventIdOption[]>(() => {
    if (!data.fmt.windows) return [];
    const m = new Map<string, { count: number; provider: string }>();
    for (const e of E) {
      if (!e.win || !e.win.id) continue;
      const x = m.get(e.win.id);
      if (x) x.count++; else m.set(e.win.id, { count: 1, provider: e.win.provider });
    }
    return [...m.entries()].sort((a, b) => b[1].count - a[1].count || +a[0] - +b[0])
      .map(([id, x]) => ({ id, count: x.count, label: winEventLabel(id, x.provider, L) }));
  }, [E, data.fmt.windows, L]);
  // Filtre par jours et par heures du jour (valeurs telles que saisies)
  const [whenInput, setWhenInput] = useState<WhenInput>(initial?.when ?? NO_WHEN);
  const when = useMemo(() => {
    const w = { dayFrom: parseDay(whenInput.dayFrom), dayTo: parseDay(whenInput.dayTo), timeFrom: parseClock(whenInput.timeFrom), timeTo: parseClock(whenInput.timeTo) };
    return w.dayFrom === null && w.dayTo === null && w.timeFrom === null && w.timeTo === null ? null : w;
  }, [whenInput]);
  const help = usePopover<HTMLDivElement>();
  const [formatOpen, setFormatOpen] = useState(false);
  const exportMenu = usePopover<HTMLDivElement>();
  const saved = useSaved();
  // Suggestions de la zone de recherche
  const [caret, setCaret] = useState(0);
  const [sugOpen, setSugOpen] = useState(false);
  const [sugIdx, setSugIdx] = useState(-1);
  const pendingCaret = useRef<number | null>(null);
  // Champs présents dans le fichier, pour la syntaxe de recherche `champ:valeur`
  const keys = useMemo(() => collectKeys(E), [E]);

  const searchEl = useRef<HTMLInputElement>(null);
  const listEl = useRef<HTMLDivElement>(null);
  // Plusieurs lecteurs sont montés en même temps (un par onglet) : identifiants uniques
  const uid = useId();
  const toastTimer = useRef<number | undefined>(undefined);
  const pendingScroll = useRef<number | null>(null);
  const scrollTries = useRef(0);
  const [, setScrollRetry] = useState(0);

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
  const issue = issueId && issues ? issues.find((i) => i.rule.id === issueId) ?? null : null;

  // Mémorise les filtres avec le fichier (réouverture depuis « Fichiers récents »)
  const onStateRef = useRef(onState);
  onStateRef.current = onState;
  useEffect(() => {
    if (!onStateRef.current) return;
    const id = setTimeout(() => onStateRef.current?.({ query, regex, source, levels, when: whenInput, eventIds: [...eventIds], period: range ? range.t : zoom, pins: [...notes.entries()] }), 600);
    return () => clearTimeout(id);
  }, [query, regex, source, levels, whenInput, eventIds, range, zoom, notes]);

  // Recherche différée pendant la frappe
  useEffect(() => {
    if (queryInput === query) return;
    const id = setTimeout(() => { setQuery(queryInput); setLimit(PAGE); setContextId(null); }, 160);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryInput]);

  const view = useMemo(
    () => computeView(E, hMin, hMax, { query, regex, levels, source, range: range ? range.t : zoom, group, newest, issue: issue ? issue.ids : null, lang: L, keys, pins: onlyPins ? pins : null, follow, when, eventIds: eventIds.size ? eventIds : null }),
    [E, hMin, hMax, zoom, query, regex, levels, source, range, group, newest, issue, L, keys, pins, onlyPins, follow, when, eventIds, ui.tz],
  );
  const suggestions = useMemo<Suggestion[]>(() => {
    if (!sugOpen) return [];
    // Zone vide : recherches récentes ; sinon champs et valeurs (pas en mode regex)
    if (!queryInput.trim()) return saved.history.map((h) => ({ label: h, value: h, caret: h.length }));
    return regex ? [] : suggest(queryInput, caret, keys, E, !!data.merged, fmtNum);
  }, [sugOpen, queryInput, caret, regex, keys, E, data.merged, saved.history]);
  const showingHistory = sugOpen && !queryInput.trim() && suggestions.length > 0;
  const acceptSuggestion = (sg: Suggestion) => {
    setQueryInput(sg.value);
    setCaret(sg.caret);
    pendingCaret.current = sg.caret;
    setSugIdx(-1);
    // « champ: » accepté : on enchaîne sur ses valeurs
    setSugOpen(sg.value.slice(0, sg.caret).endsWith(':'));
  };
  // Replace le curseur après l'insertion d'une suggestion
  useEffect(() => {
    if (pendingCaret.current === null || !searchEl.current) return;
    searchEl.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  });
  // Surlignages personnalisés : première règle dont le texte figure dans la ligne
  const marks = useMemo(() => saved.highlights.map((h) => ({ re: new RegExp(escapeRe(h.text), 'i'), color: h.color })), [saved.highlights]);

  const inContext = contextId !== null;
  const filteredSet = useMemo(() => (inContext ? new Set(view.filtered.map((e) => e.id)) : null), [view, inContext]);

  // ---------- Actions ----------

  const resetPage = () => setLimit(PAGE);
  const setSearch = (value: string, isRegex: boolean) => {
    setQueryInput(value); setQuery(value); setRegex(isRegex); resetPage(); setContextId(null);
  };
  const clearQuery = () => { setQueryInput(''); setQuery(''); resetPage(); };
  /** Ajoute un terme à la recherche en cours (en repassant en mode texte si besoin). */
  const addTerm = (term: string) => {
    const base = regex ? '' : queryInput.trim();
    setSearch((base ? base + ' ' : '') + term, false);
  };
  const togglePin = (id: number) => {
    const next = new Map(notes);
    if (next.has(id)) next.delete(id); else next.set(id, '');
    setNotes(next);
    if (!next.size) setOnlyPins(false);
    say(next.has(id) ? V.toast.pinned : V.toast.unpinned);
  };
  const setNote = (id: number, text: string) => { const next = new Map(notes); next.set(id, text); setNotes(next); };
  /** Lignes épinglées dans l'ordre du fichier, avec leur note (pour le rapport). */
  const pinned = () => [...notes.entries()].sort((x, y) => x[0] - y[0]).map(([id, note]) => ({ entry: E[id], note }));
  const changeLevels = (lv: Record<LevelKey, boolean>) => { setLevels(lv); resetPage(); setContextId(null); };
  const resetFilters = () => {
    setQueryInput(''); setQuery(''); setSource(''); setRange(null); setZoom(null); setLevels(ALL_LEVELS()); setIssueId(null); setOnlyPins(false); setFollow(null); setWhenInput(NO_WHEN); setEventIds(new Set()); resetPage(); setContextId(null);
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
    if (!(hMax > hMin)) return;
    if (range && range.idx[0] === a && range.idx[1] === b) { setRange(null); resetPage(); return; }
    const w = (hMax - hMin) / HIST_N;
    const t0 = hMin + a * w;
    const t1 = b === HIST_N - 1 ? hMax + 1 : hMin + (b + 1) * w;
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
  const exportFiltered = (format: 'text' | 'csv' | 'json') => {
    const f = view.filtered;
    const base = data.fileName.replace(/\.[^./]+$/, '') + V.exportSuffix;
    if (format === 'csv') download(base + '.csv', toCsv(f), 'text/csv');
    else if (format === 'json') download(base + '.json', toJson(f), 'application/json');
    else {
      const lines = f.map((e) => e.raw).join('\n');
      const body = allXml ? '<?xml version="1.0" encoding="utf-8"?>\n<Events>\n' + lines + '\n</Events>\n' : lines + '\n';
      download(base + (allXml ? '.xml' : '.log'), body, allXml ? 'application/xml' : 'text/plain');
    }
    exportMenu.setOpen(false);
    say(V.toast.exported(fmtNum(f.length), f.length));
  };

  // ---------- Panneau latéral redimensionnable ----------

  // Le panneau se place à droite de la liste (largeur réglable) ou dessous (hauteur réglable)
  const below = ui.detailPos === 'bottom';
  const clampSide = (v: number) => (below
    ? Math.min(Math.round(window.innerHeight * 0.7), Math.max(SIDE_MIN_H, v))
    : Math.min(sideMax(), Math.max(SIDE_MIN, v)));
  const sideSize = below ? sideHeight : sideWidth;
  const setSide = (v: number) => (below ? setSideHeight(v) : setSideWidth(v));
  const startResize = (e: RPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const p0 = below ? e.clientY : e.clientX;
    const s0 = sideSize;
    let v = s0;
    setResizing(true);
    const move = (ev: PointerEvent) => { v = clampSide(s0 + (p0 - (below ? ev.clientY : ev.clientX))); setSide(v); };
    const up = () => {
      setResizing(false); savePref(below ? 'sideH' : 'side', v);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const nudgeSide = (d: number) => {
    const v = clampSide(sideSize + d);
    setSide(v); savePref(below ? 'sideH' : 'side', v);
  };

  // Largeur de la colonne Source, réglable à la souris depuis l'en-tête de la liste
  const startColResize = (e: RPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = srcW;
    let w = w0;
    const move = (ev: PointerEvent) => { w = Math.min(600, Math.max(70, w0 + ev.clientX - x0)); setSrcW(w); };
    const up = () => { savePref('srcW', w); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // ---------- Liste visible ----------

  const ctx = contextId !== null ? E[contextId] : null;
  const ctxList = useMemo(
    () => (contextId === null ? null : E.slice(Math.max(0, contextId - contextSpan), Math.min(E.length, contextId + contextSpan + 1))),
    [E, contextId, contextSpan],
  );
  const full = ctxList ?? view.rows;
  // Défilement continu quand les lignes ont toutes la même hauteur ; avec le retour à la ligne
  // (hauteurs variables) ou sans mise en page mesurable, on garde la pagination.
  const virt = useVirtual(listEl, full.length, wrap, [ui.density, ui.textSize, ui.font, ui.delta, ui.lineNumbers, srcW].join('|'), full);
  let list = full;
  let remaining = 0;
  if (!virt.active && !ctx) { remaining = full.length - limit; list = full.slice(0, limit); }
  const hasMore = remaining > 0;
  const windowed = virt.active ? list.slice(virt.start, virt.end) : list;
  // Colonnes de la grille : n°, heure, écart, niveau, source, message
  const cols = [ui.lineNumbers && '64px', multiDay ? '156px' : '112px', ui.delta && '86px', '50px', data.merged && 'minmax(0, 150px)', 'minmax(0, ' + srcW + 'px)', 'minmax(0, 1fr)'].filter(Boolean).join(' ');
  // Un écart est « grand » s'il dépasse nettement l'intervalle moyen entre deux lignes
  const gapBig = Math.max(1000, (20 * span) / Math.max(1, view.filtered.length));
  const offset = virt.active ? virt.start : 0;

  const move = (d: number) => {
    if (!list.length) return;
    const idx = selectedId === null ? -1 : list.findIndex((e) => e.id === selectedId);
    if (idx === list.length - 1 && d > 0 && hasMore) { setLimit(limit + PAGE); return; }
    const next = idx < 0 ? (d > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, idx + d));
    pendingScroll.current = list[next].id;
    setSelectedId(list[next].id);
    setShowDiag(false);
  };

  /** Sélectionne la première entrée à partir de l'heure saisie. */
  const gotoTime = (value: string) => {
    const target = parseTimeInput(value, data.tMin);
    if (target === null) { say(V.toast.badTime); return; }
    const idx = full.findIndex((e) => e.time !== null && (newest && !ctx ? e.time <= target : e.time >= target));
    if (idx < 0) { say(V.toast.noTime); return; }
    if (idx >= limit) setLimit(idx + PAGE);
    pendingScroll.current = full[idx].id;
    setSelectedId(full[idx].id);
    setShowDiag(false);
  };

  // Suivi en direct : quand le fichier est relu, aller aux lignes les plus récentes
  const prevEntries = useRef(E);
  useEffect(() => {
    if (prevEntries.current === E) return;
    prevEntries.current = E;
    if (live && full.length && !ctx) pendingScroll.current = (newest ? full[0] : full[full.length - 1]).id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [E]);

  // Nouveaux résultats : retour en haut de la liste
  useEffect(() => { if (listEl.current) listEl.current.scrollTop = 0; }, [full]);

  // Fait défiler jusqu'à la ligne ciblée après rendu
  useEffect(() => {
    const id = pendingScroll.current;
    if (id === null) return;
    if (virt.active) {
      const idx = list.findIndex((e) => e.id === id);
      if (idx < 0) { pendingScroll.current = null; return; }
      virt.reveal(idx);
    }
    const el = listEl.current?.querySelector<HTMLElement>('[data-row="' + id + '"]');
    // En défilement virtuel, la ligne peut n'être montée qu'au rendu suivant : on réessaie alors.
    // En hauteurs variables, sa position n'est exacte qu'une fois les lignes voisines mesurées : quelques essais.
    if (virt.active && scrollTries.current < 6) {
      const box = listEl.current!.getBoundingClientRect();
      const r = el?.getBoundingClientRect();
      if (!r || r.top < box.top || r.bottom > box.bottom) { scrollTries.current++; if (!el) return; setScrollRetry((n) => n + 1); return; }
    }
    scrollTries.current = 0;
    pendingScroll.current = null;
    if (el) { if (!virt.active) el.scrollIntoView({ block: 'nearest' }); el.focus({ preventScroll: true }); }
  });

  // Raccourcis clavier globaux (gestionnaire relu à chaque rendu via une ref)
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (!active) return;
    const target = e.target as HTMLElement | null;
    const tag = (target?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (e.key === 'Escape') {
      if (typing) {
        if (target === searchEl.current && queryInput) { e.preventDefault(); clearQuery(); } else target?.blur();
        return;
      }
      if (panel) { e.preventDefault(); setPanel(null); return; }
      if (selectedId !== null) { e.preventDefault(); setSelectedId(null); return; }
      if (contextId !== null) { e.preventDefault(); setContextId(null); }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); searchEl.current?.focus(); return; }
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); move(1); return; }
    if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); move(-1); return; }
    if (e.key === 'c' && selectedId !== null) { e.preventDefault(); toggleContext(selectedId); return; }
    if (e.key === 'b' && selectedId !== null) { e.preventDefault(); togglePin(selectedId); }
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

  const nIssues = issues ? issues.filter((i) => i.rule.severity !== 'low').length : 0;

  const pills: Pill[] = [];
  if (queryInput) pills.push({ key: 'q', label: regex ? V.pill.regex : V.pill.text, value: queryInput, aria: V.removeSearch, clear: clearQuery });
  if (source) pills.push({ key: 's', label: V.pill.source, value: source, aria: V.removeSource, clear: () => { setSource(''); resetPage(); } });
  if (period) pills.push({ key: 'p', label: V.pill.period, value: fmtAxis(period[0], period[1] - period[0]) + ' → ' + fmtAxis(period[1], period[1] - period[0]), aria: V.removePeriod, clear: () => { setRange(null); setZoom(null); resetPage(); } });
  if (!allLevels) pills.push({ key: 'l', label: V.pill.levels, value: LEVELS.filter((l) => levels[l] && (data.lvTotals[l] || 0) > 0).map((l) => t.levels[l]).join(', '), aria: V.removeLevels, clear: () => changeLevels(ALL_LEVELS()) });
  if (eventIds.size) pills.push({ key: 'e', label: V.pill.eventId, value: [...eventIds].sort((a, b) => +a - +b).join(', '), aria: V.removeEventIds, clear: () => { setEventIds(new Set()); resetPage(); } });
  if (when && (when.dayFrom !== null || when.dayTo !== null)) {
    const a = when.dayFrom !== null ? fmtDay(when.dayFrom) : '…';
    const b = when.dayTo !== null ? fmtDay(when.dayTo) : '…';
    pills.push({ key: 'd', label: V.pill.days, value: a === b ? a : a + ' → ' + b, aria: V.removeDays, clear: () => { setWhenInput({ ...whenInput, dayFrom: '', dayTo: '' }); resetPage(); } });
  }
  if (when && (when.timeFrom !== null || when.timeTo !== null)) {
    const value = when.timeFrom !== null && when.timeTo !== null ? fmtClockOfDay(when.timeFrom) + ' → ' + fmtClockOfDay(when.timeTo)
      : when.timeFrom !== null ? V.hoursAfter(fmtClockOfDay(when.timeFrom)) : V.hoursBefore(fmtClockOfDay(when.timeTo!));
    pills.push({ key: 'h', label: V.pill.hours, value, aria: V.removeHours, clear: () => { setWhenInput({ ...whenInput, timeFrom: '', timeTo: '' }); resetPage(); } });
  }
  if (issue) pills.push({ key: 'i', label: V.pill.issue, value: issue.rule.title[L], aria: V.removeIssue, clear: () => { setIssueId(null); resetPage(); } });

  const shown = view.filtered.length;
  const resultText = (shown !== total ? fmtNum(shown) + ' / ' + V.entries(fmtNum(total), total) : V.entries(fmtNum(total), total)) + (group ? ' · ' + V.groups(fmtNum(view.rows.length)) : '');
  const hl = view.re ? new RegExp(view.re.source, 'gi') : null;
  const sel = selectedId !== null ? E[selectedId] : null;
  const sideOpen = !!panel || !!sel;
  // Calculées seulement quand le panneau est ouvert
  const facets = useMemo(() => (showStats ? computeStats(view.filtered, keys) : []), [showStats, view.filtered, keys]);
  const fresh = useMemo(() => (showStats && period ? newInPeriod(E, period[0], period[1]) : null), [showStats, E, period]);
  const rare = useMemo(() => (showStats ? rareMessages(view.filtered) : []), [showStats, view.filtered]);
  const sessions = useMemo(() => (showStats && data.fmt.windows ? buildSessions(E) : []), [showStats, E, data.fmt.windows]);
  const periodCompare = useMemo(() => (showStats && period ? comparePeriods(E, period, data.tMin) : undefined), [showStats, E, period, data.tMin]);
  const mergedFiles = useMemo(() => (showStats && data.merged ? [...new Set(E.map((e) => e.file || ''))].filter(Boolean) : []), [showStats, E, data.merged]);
  const compareTwoFiles = useMemo(() => (a: string, b: string) => compareFiles(E, a, b), [E]);
  const incidents = useMemo(() => (showDiag ? findIncidents(E, data.tMin, data.tMax) : []), [showDiag, E, data.tMin, data.tMax]);
  const similar = (msg: string) => escapeRe(msg.slice(0, 120)).replace(/\d+/g, '\\d+');

  return (
    <>
      {/* Boutons propres à ce fichier, placés dans l'en-tête commun (rendu une seule fois par App) */}
      {active && actionsEl && createPortal(
        <>
          {onToggleLive && (
            <button className="btn toggle" type="button" aria-pressed={!!live} onClick={onToggleLive} title={V.liveTitle} aria-label={V.live}>
              <span className={live ? 'live-dot on' : 'live-dot'} aria-hidden="true" /><span className="wide">{V.live}</span>
            </button>
          )}
          <button className="btn toggle" type="button" aria-pressed={showStats} onClick={() => setPanel(showStats ? null : 'stats')} title={t.stats.buttonTitle} aria-label={t.stats.button}>
            <IconChart /><span className="wide">{t.stats.button}</span>
          </button>
          <button className="btn toggle" type="button" aria-pressed={showDiag} onClick={() => setShowDiag(!showDiag)} title={V.diagnoseTitle}>
            <IconStethoscope /><span className="wide">{V.diagnose}</span>
            {nIssues > 0 && <span className="lv lv-error" style={{ minWidth: 22 }}>{nIssues}</span>}
          </button>
        </>,
        actionsEl,
      )}

      <div className="viewer">
        {data.notice && <div role="status" className="panel notice">{noticeText(data.notice, t)}</div>}

        <div className="toolbar">
          <div className="searchbox" style={{ flex: '1 1 300px', minWidth: 0 }}>
            <IconSearch size={18} />
            <label className="sr" htmlFor={uid + 'q'}>{V.searchLabel}</label>
            <input id={uid + 'q'} ref={searchEl} className="bare mono" type="text" autoComplete="off" spellCheck={false}
              role="combobox" aria-expanded={suggestions.length > 0} aria-controls={uid + 'sug'} aria-autocomplete="list"
              aria-activedescendant={sugIdx >= 0 ? uid + 'sug' + sugIdx : undefined}
              placeholder={regex ? V.regexPlaceholder : V.searchPlaceholder}
              value={queryInput}
              onChange={(e) => { setQueryInput(e.target.value); setCaret(e.target.selectionStart ?? e.target.value.length); setSugOpen(true); setSugIdx(-1); }}
              onFocus={() => setSugOpen(true)}
              onClick={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onBlur={() => { setSugOpen(false); setSugIdx(-1); savedActions.remember(queryInput); }}
              onKeyDown={(e) => {
                const n = suggestions.length;
                if (e.key === 'ArrowDown' && n) { e.preventDefault(); setSugIdx((sugIdx + 1) % n); }
                else if (e.key === 'ArrowUp' && n) { e.preventDefault(); setSugIdx((sugIdx - 1 + n) % n); }
                else if ((e.key === 'Enter' || e.key === 'Tab') && n && sugIdx >= 0) { e.preventDefault(); acceptSuggestion(suggestions[sugIdx]); }
                else if (e.key === 'Enter') { savedActions.remember(queryInput); setSugOpen(false); }
                // Échap ferme d'abord la liste, sans effacer la recherche
                else if (e.key === 'Escape' && n) { e.stopPropagation(); setSugOpen(false); setSugIdx(-1); }
              }}
              style={{ flex: 1, minWidth: 0 }} />
            <ul id={uid + 'sug'} className="suggest" role="listbox" aria-label={showingHistory ? V.recent : V.suggestions} hidden={suggestions.length === 0}>
              {showingHistory && <li className="suggest-head" role="presentation">{V.recent}</li>}
              {suggestions.map((sg, i) => (
                // mousedown : garder le focus dans le champ pendant le clic
                <li key={sg.label + i} id={uid + 'sug' + i} role="option" aria-selected={i === sugIdx} className={i === sugIdx ? 'on' : ''}
                  onMouseDown={(e) => { e.preventDefault(); acceptSuggestion(sg); }} onMouseEnter={() => setSugIdx(i)}>
                  {showingHistory && <IconHistory size={14} />}
                  <span className="mono">{sg.label}</span>
                  {sg.hint && <span className="hint">{sg.hint}</span>}
                </li>
              ))}
              {showingHistory && (
                <li role="presentation" className="suggest-foot">
                  <button type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => { e.preventDefault(); savedActions.clearHistory(); }}>{V.clearHistory}</button>
                </li>
              )}
            </ul>
            {queryInput && (
              <button className="mini" type="button" onClick={() => { clearQuery(); searchEl.current?.focus(); }} aria-label={V.clearSearch} title={V.clearSearch}>
                <IconClose size={14} width={2.4} />
              </button>
            )}
            <button className="mini" type="button" aria-pressed={regex} onClick={() => { setRegex(!regex); resetPage(); }} aria-label={V.regex} title={V.regex}>.*</button>
            <div className="popover-wrap" ref={help.ref}>
              <button className="mini" type="button" aria-expanded={help.open} aria-haspopup="dialog" onClick={() => help.setOpen(!help.open)} aria-label={V.searchHelp} title={V.searchHelp}><IconHelp size={16} /></button>
              {help.open && (
                <div className="popover help" role="dialog" aria-label={V.searchHelp}>
                  <span className="lbl">{V.searchHelp}</span>
                  <dl>
                    {V.help.map(([ex, text]) => (
                      <div key={ex}>
                        <dt><button type="button" className="fv mono" onClick={() => { setSearch(ex, false); help.setOpen(false); searchEl.current?.focus(); }}>{ex}</button></dt>
                        <dd>{text}</dd>
                      </div>
                    ))}
                  </dl>
                  <span className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>{V.helpRegex}</span>
                </div>
              )}
            </div>
          </div>
          <div className="searchbox" style={{ flex: '0 1 190px', minWidth: 140 }}>
            <IconSource />
            <label className="sr" htmlFor={uid + 'src'}>{V.sourceLabel}</label>
            <input id={uid + 'src'} className="bare mono" type="text" list={uid + 'srcs'} autoComplete="off" spellCheck={false} placeholder={V.sourcePlaceholder}
              value={source} onChange={(e) => { setSource(e.target.value); resetPage(); setContextId(null); }} style={{ flex: 1, minWidth: 0, fontSize: 13 }} />
            <datalist id={uid + 'srcs'}>
              {data.sources.map((so) => <option key={so.value} value={so.value}>{so.value + ' (' + fmtNum(so.count) + ')'}</option>)}
            </datalist>
          </div>
          {eventOptions.length > 0 && (
            <EventIdFilter options={eventOptions} selected={eventIds} onChange={(ids) => { setEventIds(ids); resetPage(); setContextId(null); }} />
          )}
          <div className="seg" role="group" aria-label={V.display}>
            <button className="sbtn" type="button" aria-pressed={group} onClick={() => togglePref('group', group, setGroup)} aria-label={V.group} title={V.groupTitle}>
              <IconGroup /><span className="wide">{V.group}</span>
            </button>
            <button className="sbtn" type="button" aria-pressed={newest} onClick={() => togglePref('newest', newest, setNewest)} aria-label={V.newest} title={V.newestTitle}>
              <IconNewest /><span className="wide">{V.newest}</span>
            </button>
            <button className="sbtn" type="button" aria-pressed={wrap} onClick={() => togglePref('wrap', wrap, setWrap)} aria-label={V.wrap} title={V.wrapTitle}>
              <IconWrap /><span className="wide">{V.wrap}</span>
            </button>
          </div>
          {/* Copier et exporter partagent un seul bouton, pour laisser de la place à la recherche */}
          <div className="popover-wrap" ref={exportMenu.ref}>
            <button className="btn" type="button" aria-expanded={exportMenu.open} aria-haspopup="menu" onClick={() => exportMenu.setOpen(!exportMenu.open)} aria-label={V.export} title={V.exportTitle} style={{ minHeight: 42 }}>
              <IconDownload /><span className="wide">{V.export}</span>
            </button>
            {exportMenu.open && (
              <div className="popover menu" role="menu" aria-label={V.exportMenu}>
                <button type="button" role="menuitem" className="opt" onClick={() => { exportMenu.setOpen(false); copy(view.filtered.map((e) => e.raw).join('\n'), V.toast.copied(fmtNum(view.filtered.length), view.filtered.length)); }}><IconCopy size={15} /> {V.exportCopy}</button>
                <button type="button" role="menuitem" className="opt" onClick={() => exportFiltered('text')}>{V.exportText}</button>
                <button type="button" role="menuitem" className="opt" onClick={() => exportFiltered('csv')}>{V.exportCsv}</button>
                <button type="button" role="menuitem" className="opt" onClick={() => exportFiltered('json')}>{V.exportJson}</button>
              </div>
            )}
          </div>
          <SavedPanel
            current={{ query: queryInput, regex, source, levels, when: whenInput, eventIds: [...eventIds] }}
            canSave={!!queryInput.trim() || !!source || !allLevels || !!when || eventIds.size > 0}
            onApply={(f) => {
              setSearch(f.query, f.regex); setSource(f.source); setLevels({ ...ALL_LEVELS(), ...f.levels });
              setWhenInput(f.when ?? NO_WHEN); setEventIds(new Set(f.eventIds));
              say(t.saved.applied(f.name));
            }} />
          <DisplaySettings onCustomFormat={data.merged ? undefined : () => setFormatOpen(true)} />
        </div>

        {view.slow && <span role="alert" className="alert" style={{ fontSize: 13, flex: 'none' }}>{V.regexSlow}</span>}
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
          {pins.size > 0 && (
            <button className="chip" type="button" aria-pressed={onlyPins} title={V.pinnedTitle} onClick={() => { setOnlyPins(!onlyPins); resetPage(); setContextId(null); }}>
              <IconPin size={14} />{V.pinned}<span className="cnt">{fmtNum(pins.size)}</span>
            </button>
          )}
          {pills.map((pl) => (
            <button key={pl.key} className="pill" type="button" onClick={pl.clear} aria-label={pl.aria} title={V.removeFilter}>
              {pl.label} <b>{pl.value}</b><IconClose size={14} width={2.4} />
            </button>
          ))}
          {range && <button className="btn btn-sm" type="button" onClick={() => { setZoom(range.t); setRange(null); resetPage(); }}>{V.histZoom}</button>}
          {zoom && !range && <button className="btn btn-sm" type="button" onClick={() => { setZoom(null); resetPage(); }}>{V.histReset}</button>}
          {pills.length > 1 && <button className="btn btn-ghost btn-sm" type="button" onClick={resetFilters}>{V.clearAll}</button>}
          <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {span > 0 && (
              <WhenFilter key={ui.tz} value={whenInput} multiDay={multiDay} minDay={toDateInput(data.tMin)} maxDay={toDateInput(data.tMax)}
                onChange={(v) => { setWhenInput(v); resetPage(); setContextId(null); }} />
            )}
            {span > 0 && (
              <label className="goto hide-sm" title={V.gotoTime}>
                <IconClock size={14} /><span className="sr">{V.gotoTime}</span>
                <input key={ui.tz} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} size={multiDay ? 19 : 8} placeholder={toTimeInput(data.tMin, multiDay)}
                  onKeyDown={(e) => { if (e.key === 'Enter') gotoTime(e.currentTarget.value); }} onChange={(e) => { if (/:\d{2}:\d{2}$/.test(e.target.value.trim())) gotoTime(e.target.value); }} />
              </label>
            )}
            <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{resultText}</span>
          </span>
        </div>

        {view.hist && (
          <Histogram hist={view.hist} tMin={hMin} tMax={hMax} rangeIdx={range ? range.idx : null} drag={drag}
            open={histOpen} onToggle={() => { setHistOpen(!histOpen); savePref('hist', !histOpen); }}
            onDown={(i) => setDrag({ a: i, b: i })}
            onEnter={(i) => { if (drag && drag.b !== i) setDrag({ a: drag.a, b: i }); }}
            onPick={(i) => applyRange(i, i)} />
        )}

        <div className={below ? 'split below' : 'split'}>
          <section className="panel listpanel" aria-label={V.listAria}>
            {follow && !ctx && (() => {
              // Durée couverte par l'identifiant suivi, entre sa première et sa dernière entrée datée
              const times = view.filtered.filter((e) => e.time !== null).map((e) => e.time!);
              const dur = times.length > 1 ? fmtDuration(Math.max(...times) - Math.min(...times)) : null;
              return (
                <div className="ctxbar">
                  <IconRoute stroke="var(--accent)" />
                  <span style={{ flex: '1 1 240px' }}>
                    {V.following(follow.length > 40 ? follow.slice(0, 40) + '…' : follow, V.entries(fmtNum(view.filtered.length), view.filtered.length), dur)}
                    {!data.merged && ' ' + V.followHint}
                  </span>
                  <button className="btn btn-sm" type="button" onClick={() => { setFollow(null); resetPage(); }}>{V.stopFollow}</button>
                </div>
              );
            })()}
            {ctx && (
              <div className="ctxbar">
                <IconContext stroke="var(--accent)" />
                <span style={{ flex: '1 1 240px' }}>{V.context(ctx.n, fmtNum(list.length))}</span>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => { pendingScroll.current = ctx.id; setContextSpan(contextSpan + 60); }}>{V.widen}</button>
                <button className="btn btn-sm" type="button" onClick={() => { pendingScroll.current = ctx.id; setContextId(null); }}>{V.back}</button>
              </div>
            )}
            <div ref={listEl} className={'list' + (wrap ? ' wrap' : '') + (ui.lineNumbers ? '' : ' nolines')} style={{ '--cols': cols } as CSSProperties}>
              <div className="row head" aria-hidden="true">
                {ui.lineNumbers && <span className="c-n">{V.cols.n}</span>}<span>{V.cols.time}</span>{ui.delta && <span className="c-d">{V.cols.delta}</span>}<span>{V.cols.level}</span>{data.merged && <span className="c-f">{V.cols.file}</span>}<span className="c-s col-head">{V.cols.source}<span className="col-resize" title={V.resizeColumn} onPointerDown={startColResize} /></span><span>{V.cols.message}</span>
              </div>
              {virt.active && <div aria-hidden="true" style={{ height: virt.before }} />}
              {windowed.map((e, k) => {
                let msg = displayMsg(e, L);
                if (msg.length > 1500) msg = msg.slice(0, 1500) + '…';
                if (!wrap) msg = msg.replace(/\r?\n/g, ' ↵ ');
                const gi = !ctx && view.groupInfo ? view.groupInfo.get(e.id) : undefined;
                const rule = e.lv === 'fatal' || e.lv === 'error' || e.lv === 'warn' ? diagnose(e)[0] : undefined;
                const mark = marks.length ? marks.find((m) => m.re.test(e.raw)) : undefined;
                let cls = 'row r-' + e.lv + ((offset + k) % 2 ? '' : ' alt') + (mark ? ' hl hl-' + mark.color : '') + (selectedId === e.id ? ' sel' : '');
                if (ctx) { if (e.id === ctx.id) cls += ' ctx-target'; else if (!filteredSet?.has(e.id)) cls += ' dim'; }
                return (
                  <button key={e.id} type="button" data-row={e.id} data-idx={offset + k} className={cls}
                    onClick={() => { setSelectedId(selectedId === e.id ? null : e.id); setShowDiag(false); }}
                    title={e.time !== null ? fmtFull(e.time, e.timeOnly) : V.noTime}>
                    {ui.lineNumbers && <span className="c-n">{e.n}</span>}
                    <span className="c-t">{e.time !== null ? (multiDay ? fmtClockD(e.time) : fmtClock(e.time)) : '—'}</span>
                    {ui.delta && (() => {
                      // Écart avec la ligne affichée juste au-dessus
                      const prev = offset + k > 0 ? list[offset + k - 1] : null;
                      const d = prev && prev.time !== null && e.time !== null ? Math.abs(e.time - prev.time) : null;
                      return <span className={'c-d' + (d !== null && d >= gapBig ? ' big' : '')}>{d === null ? '' : fmtDelta(d)}</span>;
                    })()}
                    <span><span className={'lv lv-' + e.lv} aria-label={t.levels[e.lv]}>{LV_SHORT[e.lv]}</span></span>
                    {data.merged && <span className="c-f" title={e.file}>{e.file}</span>}
                    <span className="c-s">{e.source || ''}</span>
                    <span className="c-m">
                      {pins.has(e.id) && <span className="pin-mark" aria-hidden="true" title={notes.get(e.id) || V.pinned}><IconPin size={13} />{notes.get(e.id) ? <span className="pin-note">{notes.get(e.id)}</span> : null}</span>}
                      {rule && <span className="diag-mark" aria-hidden="true" style={{ color: SEV_COLOR[rule.severity] }} title={rule.title[L]}><IconStethoscope size={13} /></span>}
                      {gi && gi.count > 1 && <span className="gcount">×{fmtNum(gi.count)}</span>}
                      {highlight(msg, hl).map((sg, i) => (sg.hit ? <span key={i} className="hit">{sg.t}</span> : <span key={i}>{sg.t}</span>))}
                      {e.extra.length > 0 && <span className="xtra">{V.extraLines(e.extra.length)}</span>}
                    </span>
                  </button>
                );
              })}
              {virt.active && <div aria-hidden="true" style={{ height: virt.after }} />}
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
              <span><kbd>b</kbd> {V.keys.pin}</span>
              <span className="legend"><IconStethoscope size={13} /> {V.diagLegend}</span>
              <span><kbd>Esc</kbd> {V.keys.close}</span>
              <span style={{ marginLeft: 'auto' }}>
                {ctx ? '' : V.shown(fmtNum(list.length), hasMore ? fmtNum(view.rows.length) : null)}
              </span>
            </div>
          </section>

          {sideOpen && (
            <>
              <button type="button" className={'resizer' + (resizing ? ' active' : '')} aria-label={t.detail.resize} title={t.detail.resize}
                onPointerDown={startResize}
                onKeyDown={(e) => { if (e.key === (below ? 'ArrowUp' : 'ArrowLeft')) { e.preventDefault(); nudgeSide(32); } if (e.key === (below ? 'ArrowDown' : 'ArrowRight')) { e.preventDefault(); nudgeSide(-32); } }} />
              <button className="sheet-backdrop" type="button" aria-label={t.detail.close} onClick={() => { setPanel(null); setSelectedId(null); }} />
              <aside className="panel side" style={below ? { height: sideHeight } : { width: sideWidth }} aria-label={showDiag ? t.diag.overviewTitle : showStats ? t.stats.title : t.detail.aria}>
                {showDiag
                  ? <DiagnosticPanel issues={issues} activeId={issueId} onShow={showIssue} onClose={() => setShowDiag(false)}
                    onCopyReport={() => copy(buildReport(data, issues ?? [], incidents, pinned(), L, t), t.report.copied)}
                    onDownloadReport={() => download(data.fileName.replace(/\.[^./]+$/, '') + t.report.suffix + '.md', buildReport(data, issues ?? [], incidents, pinned(), L, t), 'text/markdown')}
                    incidents={incidents}
                    onShowPeriod={(inc) => { setZoom([inc.start - 1000, inc.end + 1000]); setRange(null); resetPage(); setContextId(null); setSelectedId(null); setPanel(null); }} />
                  : showStats
                    ? <StatsPanel facets={facets} total={view.filtered.length} onClose={() => setPanel(null)}
                      fresh={fresh} rare={rare} sessions={sessions}
                      chart={<FieldChart entries={view.filtered} keys={keys} tMin={period ? period[0] : hMin} tMax={period ? period[1] : hMax} />}
                      periods={periodCompare} files={mergedFiles} compareFiles={compareTwoFiles}
                      onFollowSession={(x) => { setFollow(x.logonId); resetPage(); setContextId(null); setPanel(null); }}
                      onPickMessage={(e) => { setSearch(similar(e.msg), true); say(V.toast.similar); }}
                      onPick={(_f, r) => {
                        if (r.term) addTerm(r.term);
                        else if (r.sample) setSearch(similar(r.sample.msg), true);
                        say(V.toast.search(r.value.length > 60 ? r.value.slice(0, 60) + '…' : r.value));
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
                      onSource={() => { setSource(sel.source || ''); resetPage(); setContextId(null); say(V.toast.source(sel.source || '')); }}
                      onSimilar={() => { setSearch(similar(sel.msg), true); say(V.toast.similar); }}
                      onCopy={() => copy(sel.raw, V.toast.entryCopied)}
                      onSearchValue={(v) => { setSearch(quote(v), false); say(V.toast.search(v.length > 60 ? v.slice(0, 60) + '…' : v)); }}
                      onExcludeValue={(v) => { addTerm('-' + quote(v)); say(V.toast.excluded(v.length > 60 ? v.slice(0, 60) + '…' : v)); }}
                      onExcludeSource={() => { addTerm('-source:' + quote(sel.source || '')); setSelectedId(null); say(V.toast.excluded(sel.source || '')); }}
                      pinned={pins.has(sel.id)}
                      note={notes.get(sel.id) ?? ''}
                      onNote={(text) => setNote(sel.id, text)}
                      onPin={() => togglePin(sel.id)}
                      onFollow={(id) => { setFollow(id); resetPage(); setContextId(null); }}
                      onEventId={(id) => { setEventIds(new Set([id])); resetPage(); setContextId(null); say(V.toast.eventId(id)); }}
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
            resetFilters();
            onReplaceData(next);
            say(t.format.applied(fmtNum(next.entries.filter((e) => e.time !== null || e.level !== null).length)));
          }} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
