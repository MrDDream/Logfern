// Lecteur : barre supérieure, recherche et filtres, histogramme, liste et détail.

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Brand } from './Brand';
import { DetailPanel } from './DetailPanel';
import { Histogram } from './Histogram';
import {
  IconClock, IconClose, IconContext, IconCopy, IconDownload, IconFolder, IconGroup, IconNewest, IconSearch, IconSearchEmpty, IconSource, IconWrap,
} from './Icons';
import type { LoadedData } from '../lib/load';
import { highlight } from '../lib/parse';
import { escapeRe, fmtAxis, fmtClock, fmtClockD, fmtDuration, fmtFull, fmtNum, fmtSize, plural } from '../lib/format';
import { ALL_LEVELS, computeView, HIST_N } from '../lib/view';
import { FMT_LABEL, LEVELS, LV_LABEL, LV_SHORT, PAGE, type Format, type LevelKey } from '../lib/types';

interface Props {
  data: LoadedData;
  onOpenFile: (file: File) => void;
  onClose: () => void;
}

// ---------- Préférences d'affichage mémorisées ----------

const PREF_KEY = 'logfern.prefs';
type Prefs = { group?: boolean; newest?: boolean; wrap?: boolean };
function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch { return {}; }
}
function savePref(k: keyof Prefs, v: boolean) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...loadPrefs(), [k]: v })); } catch { /* stockage indisponible */ }
}

const ONLY_ERRORS: Record<LevelKey, boolean> = { fatal: true, error: true, warn: false, info: false, debug: false, trace: false, none: false };
const ERRORS_AND_WARNS: Record<LevelKey, boolean> = { ...ONLY_ERRORS, warn: true };

interface Pill { label: string; value: string; aria: string; clear: () => void }

export function Viewer({ data, onOpenFile, onClose }: Props) {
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

  const searchEl = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const pendingScroll = useRef<number | null>(null);

  const say = (msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Recherche différée pendant la frappe
  useEffect(() => {
    if (queryInput === query) return;
    const t = setTimeout(() => { setQuery(queryInput); setLimit(PAGE); setContextId(null); }, 160);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryInput]);

  const view = useMemo(
    () => computeView(E, data.tMin, data.tMax, { query, regex, levels, source, range: range ? range.t : null, group, newest }),
    [E, data.tMin, data.tMax, query, regex, levels, source, range, group, newest],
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
    setQueryInput(''); setQuery(''); setSource(''); setRange(null); setLevels(ALL_LEVELS()); resetPage(); setContextId(null);
  };
  const togglePref = (k: keyof Prefs, cur: boolean, set: (v: boolean) => void) => { set(!cur); savePref(k, !cur); resetPage(); };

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

  const copy = (text: string, okMsg: string) => {
    if (!navigator.clipboard) { say('La copie n’est pas disponible dans ce navigateur.'); return; }
    navigator.clipboard.writeText(text).then(() => say(okMsg), () => say('La copie a été refusée par le navigateur.'));
  };

  const allXml = view.filtered.length > 0 && view.filtered[0].format === 'windows' && view.filtered[0].raw.charAt(0) === '<';
  const exportFiltered = () => {
    const f = view.filtered;
    const lines = f.map((e) => e.raw).join('\n');
    const body = allXml ? '<?xml version="1.0" encoding="utf-8"?>\n<Events>\n' + lines + '\n</Events>\n' : lines + '\n';
    const url = URL.createObjectURL(new Blob([body], { type: (allXml ? 'application/xml' : 'text/plain') + ';charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = data.fileName.replace(/\.[^./]+$/, '') + '-filtre' + (allXml ? '.xml' : '.log');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(plural(f.length, 'entrée exportée', 'entrées exportées'));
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
  const fmtText = data.kind || (domPct >= 85
    ? FMT_LABEL[dom]
    : 'Mixte : ' + fmtKeys.slice(0, 3).map((k) => FMT_LABEL[k] + ' ' + Math.round(((data.fmt[k] || 0) / total) * 100) + ' %').join(', '));
  const multiDay = span > 0 && (span > 86400000 || new Date(data.tMin).getDate() !== new Date(data.tMax).getDate());
  const nErr = (data.lvTotals.error || 0) + (data.lvTotals.fatal || 0);
  const nWarn = data.lvTotals.warn || 0;

  const pills: Pill[] = [];
  if (queryInput) pills.push({ label: regex ? 'Regex' : 'Texte', value: queryInput, aria: 'Retirer la recherche', clear: clearQuery });
  if (source) pills.push({ label: 'Source', value: source, aria: 'Retirer le filtre de source', clear: () => { setSource(''); resetPage(); } });
  if (range) pills.push({ label: 'Période', value: fmtAxis(range.t[0], span) + ' → ' + fmtAxis(range.t[1], span), aria: 'Retirer la période', clear: () => { setRange(null); resetPage(); } });
  const hidden = LEVELS.filter((l) => !levels[l] && (data.lvTotals[l] || 0) > 0);
  if (hidden.length) pills.push({ label: 'Masqués', value: hidden.map((l) => LV_LABEL[l]).join(', '), aria: 'Réafficher tous les niveaux', clear: () => changeLevels(ALL_LEVELS()) });

  const shown = view.filtered.length;
  const resultText = (shown !== total ? fmtNum(shown) + ' / ' + fmtNum(total) : fmtNum(total)) + (shown > 1 ? ' entrées' : ' entrée') + (group ? ' · ' + fmtNum(view.rows.length) + ' groupes' : '');
  const hl = view.re ? new RegExp(view.re.source, 'gi') : null;
  const sel = selectedId !== null ? E[selectedId] : null;

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onOpenFile(file);
    e.target.value = '';
  };

  return (
    <>
      <header className="topbar">
        <Brand />
        <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 16, borderLeft: '1px solid #1F262A' }}>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span className="mono" style={{ fontSize: 14, fontWeight: 500, color: '#F1F5F6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={data.fileName}>{data.fileName}</span>
            <span style={{ fontSize: 12.5, color: '#A7B3B8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {fmtNum(total)} entrées · {fmtSize(data.fileSize)} · {fmtText}
            </span>
          </div>
        </div>
        <div className="hide-sm" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {nErr > 0 && (
            <button className="stat" type="button" onClick={() => changeLevels(ONLY_ERRORS)} title="N’afficher que les erreurs">
              <span className="dot dot-error" />{plural(nErr, 'erreur', 'erreurs')}
            </button>
          )}
          {nWarn > 0 && (
            <button className="stat" type="button" onClick={() => changeLevels(ERRORS_AND_WARNS)} title="Afficher les alertes et les erreurs">
              <span className="dot dot-warn" />{plural(nWarn, 'alerte', 'alertes')}
            </button>
          )}
          {span > 0 && <span className="stat stat-static"><IconClock size={13} width={2.2} />sur {fmtDuration(span)}</span>}
        </div>
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
          <label className="btn">
            <IconFolder />
            <span className="wide">Ouvrir</span><span className="sr">un autre fichier</span>
            <input className="sr" type="file" onChange={pickFile} />
          </label>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Fermer le fichier" title="Fermer le fichier"><IconClose size={18} /></button>
        </div>
      </header>

      <div className="viewer">
        {data.notice && <div role="status" className="panel" style={{ padding: '9px 14px', fontSize: 13, color: '#EDC566', flex: 'none' }}>{data.notice}</div>}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flex: 'none' }}>
          <div className="searchbox" style={{ flex: '1 1 340px', minWidth: 0 }}>
            <IconSearch size={18} stroke="#A7B3B8" />
            <label className="sr" htmlFor="q">Rechercher dans les logs</label>
            <input id="q" ref={searchEl} className="bare mono" type="text" autoComplete="off" spellCheck={false}
              placeholder={regex ? 'Expression régulière, ex. timeout|refus' : 'Rechercher dans les entrées…'}
              value={queryInput} onChange={(e) => setQueryInput(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
            {queryInput && (
              <button className="mini" type="button" onClick={() => { clearQuery(); searchEl.current?.focus(); }} aria-label="Effacer la recherche" title="Effacer la recherche">
                <IconClose size={14} width={2.4} />
              </button>
            )}
            <button className="mini" type="button" aria-pressed={regex} onClick={() => { setRegex(!regex); resetPage(); }} aria-label="Expression régulière" title="Expression régulière">.*</button>
          </div>
          <div className="searchbox" style={{ flex: '0 1 230px', minWidth: 150 }}>
            <IconSource stroke="#A7B3B8" />
            <label className="sr" htmlFor="src">Filtrer par source</label>
            <input id="src" className="bare mono" type="text" list="src-list" autoComplete="off" spellCheck={false} placeholder="Source"
              value={source} onChange={(e) => { setSource(e.target.value); resetPage(); setContextId(null); }} style={{ flex: 1, minWidth: 0, fontSize: 13 }} />
            <datalist id="src-list">
              {data.sources.map((so) => <option key={so.value} value={so.value}>{so.label}</option>)}
            </datalist>
          </div>
          <div className="seg" role="group" aria-label="Affichage">
            <button className="sbtn" type="button" aria-pressed={group} onClick={() => togglePref('group', group, setGroup)} aria-label="Regrouper les répétitions" title="Regrouper les messages qui se répètent">
              <IconGroup /><span className="wide">Regrouper</span>
            </button>
            <button className="sbtn" type="button" aria-pressed={newest} onClick={() => togglePref('newest', newest, setNewest)} aria-label="Récents en haut" title="Les lignes les plus récentes en haut">
              <IconNewest /><span className="wide">Récents en haut</span>
            </button>
            <button className="sbtn" type="button" aria-pressed={wrap} onClick={() => togglePref('wrap', wrap, setWrap)} aria-label="Retour à la ligne" title="Afficher les messages longs en entier">
              <IconWrap /><span className="wide">Retour à la ligne</span>
            </button>
          </div>
          <div className="seg" role="group" aria-label="Sortie">
            <button className="sbtn" type="button" onClick={() => copy(view.filtered.map((e) => e.raw).join('\n'), plural(view.filtered.length, 'entrée copiée', 'entrées copiées'))} aria-label="Copier les lignes filtrées" title="Copier les lignes filtrées">
              <IconCopy /><span className="wide">Copier</span>
            </button>
            <button className="sbtn" type="button" onClick={exportFiltered} aria-label="Exporter les lignes filtrées" title="Télécharger les lignes filtrées">
              <IconDownload /><span className="wide">Exporter</span>
            </button>
          </div>
        </div>

        {view.err && <span role="alert" style={{ fontSize: 13, color: '#FF948A', flex: 'none' }}>Expression régulière invalide : {view.err}</span>}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, flex: 'none' }}>
          {LEVELS.filter((l) => (data.lvTotals[l] || 0) > 0).map((l) => (
            <button key={l} className="chip" type="button" aria-pressed={levels[l]} title={(levels[l] ? 'Masquer : ' : 'Afficher : ') + LV_LABEL[l]}
              onClick={() => changeLevels({ ...levels, [l]: !levels[l] })}>
              <span className={'dot dot-' + l} />{LV_LABEL[l]}<span className="cnt">{fmtNum(view.counts[l])}</span>
            </button>
          ))}
          {pills.map((pl) => (
            <button key={pl.label} className="pill" type="button" onClick={pl.clear} aria-label={pl.aria} title="Retirer ce filtre">
              {pl.label} <b>{pl.value}</b><IconClose size={14} width={2.4} />
            </button>
          ))}
          {pills.length > 1 && (
            <button className="btn btn-ghost" type="button" onClick={resetFilters} style={{ minHeight: 36, padding: '0 10px', fontSize: 13 }}>Tout effacer</button>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 13, color: '#A7B3B8' }}>{resultText}</span>
        </div>

        {view.hist && (
          <Histogram hist={view.hist} tMin={data.tMin} tMax={data.tMax} rangeIdx={range ? range.idx : null} range={range ? range.t : null} drag={drag}
            onDown={(i) => setDrag({ a: i, b: i })}
            onEnter={(i) => { if (drag && drag.b !== i) setDrag({ a: drag.a, b: i }); }}
            onPick={(i) => applyRange(i, i)} />
        )}

        <div className="split">
          <section className="panel listpanel" aria-label="Lignes de log">
            {ctx && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', padding: '8px 10px 8px 16px', borderBottom: '1px solid #2C5A3F', background: '#12211A', flex: 'none' }}>
                <IconContext stroke="#86D6A0" />
                <span style={{ fontSize: 13, color: '#D6EEDD', flex: '1 1 240px' }}>
                  Contexte de l’entrée n° {ctx.n} : {fmtNum(list.length)} entrées voisines, filtres ignorés (les non-correspondantes sont grisées).
                </span>
                <button className="btn btn-ghost" type="button" onClick={() => { pendingScroll.current = ctx.id; setContextSpan(contextSpan + 60); }} style={{ minHeight: 36, fontSize: 13 }}>Élargir</button>
                <button className="btn" type="button" onClick={() => { pendingScroll.current = ctx.id; setContextId(null); }} style={{ minHeight: 36, fontSize: 13 }}>Revenir aux résultats</button>
              </div>
            )}
            <div className={'list' + (wrap ? ' wrap' : '') + (multiDay ? ' multiday' : '')}>
              <div className="row head" aria-hidden="true">
                <span className="c-n">N°</span><span>Heure</span><span>Niv.</span><span className="c-s">Source</span><span>Message</span>
              </div>
              {list.map((e) => {
                let msg = e.msg.length > 1500 ? e.msg.slice(0, 1500) + '…' : e.msg;
                if (!wrap) msg = msg.replace(/\r?\n/g, ' ↵ ');
                const gi = !ctx && view.groupInfo ? view.groupInfo.get(e.id) : undefined;
                let cls = 'row r-' + e.lv + (selectedId === e.id ? ' sel' : '');
                if (ctx) { if (e.id === ctx.id) cls += ' ctx-target'; else if (!filteredSet?.has(e.id)) cls += ' dim'; }
                return (
                  <button key={e.id} type="button" id={'lf-row-' + e.id} className={cls}
                    onClick={() => setSelectedId(selectedId === e.id ? null : e.id)}
                    title={e.time !== null ? fmtFull(e.time, e.timeOnly) : 'Sans horodatage'}>
                    <span className="c-n">{e.n}</span>
                    <span className="c-t">{e.time !== null ? (multiDay ? fmtClockD(e.time) : fmtClock(e.time)) : '—'}</span>
                    <span><span className={'lv lv-' + e.lv} aria-label={LV_LABEL[e.lv]}>{LV_SHORT[e.lv]}</span></span>
                    <span className="c-s">{e.source || ''}</span>
                    <span className="c-m">
                      {gi && gi.count > 1 && <span className="gcount">×{fmtNum(gi.count)}</span>}
                      {highlight(msg, hl).map((sg, i) => (sg.hit ? <span key={i} className="hit">{sg.t}</span> : <span key={i}>{sg.t}</span>))}
                      {e.extra.length > 0 && <span className="xtra">+{e.extra.length} lignes</span>}
                    </span>
                  </button>
                );
              })}
              {list.length === 0 && (
                <div style={{ padding: '64px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
                  <IconSearchEmpty size={36} stroke="#5A666C" width={1.6} />
                  <span style={{ fontSize: 15, color: '#D3DCDF' }}>Aucune ligne ne correspond aux filtres.</span>
                  <button className="btn" type="button" onClick={resetFilters}>Tout effacer</button>
                </div>
              )}
              {hasMore && (
                <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}>
                  <button className="btn" type="button" onClick={() => setLimit(limit + PAGE * 2)}>
                    Afficher {fmtNum(Math.min(PAGE * 2, remaining))} de plus ({fmtNum(remaining)} restantes)
                  </button>
                </div>
              )}
            </div>
            <div className="listfoot hide-sm">
              <span><kbd>↑</kbd> <kbd>↓</kbd> naviguer</span>
              <span><kbd>/</kbd> rechercher</span>
              <span><kbd>c</kbd> contexte</span>
              <span><kbd>Échap</kbd> fermer</span>
              <span style={{ marginLeft: 'auto' }}>
                {ctx ? '' : fmtNum(Math.min(limit, view.rows.length)) + ' affichées' + (view.rows.length > limit ? ' sur ' + fmtNum(view.rows.length) : '')}
              </span>
            </div>
          </section>

          {sel && (
            <DetailPanel
              entry={sel}
              group={!ctx && view.groupInfo ? view.groupInfo.get(sel.id) ?? null : null}
              kind={data.kind}
              onClose={() => setSelectedId(null)}
              onPrev={() => move(-1)}
              onNext={() => move(1)}
              onContext={() => toggleContext(sel.id)}
              onSource={() => { setSource(sel.source || ''); resetPage(); setContextId(null); say('Filtré sur la source ' + sel.source); }}
              onSimilar={() => { setSearch(escapeRe(sel.msg.slice(0, 120)).replace(/\d+/g, '\\d+'), true); say('Recherche des messages similaires'); }}
              onCopy={() => copy(sel.raw, 'Entrée copiée')}
              onSearchValue={(v) => { setSearch(v, false); say('Recherche : ' + (v.length > 60 ? v.slice(0, 60) + '…' : v)); }}
            />
          )}
        </div>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
