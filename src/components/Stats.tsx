// Panneau « Statistiques », en onglets : vue d'ensemble (valeurs fréquentes, nouveautés), graphique d'un champ,
// comparaisons, et pour Windows les sessions, le résumé de sécurité et l'arbre des processus.
// Un onglet sans contenu n'est pas proposé ; chaque calcul n'est fait que si son onglet est ouvert.

import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { usePrefs } from '../prefs';
import { fmtNum } from '../lib/format';
import { newInPeriod, rareMessages, type Novel } from '../lib/incidents';
import type { LoadedData } from '../lib/load';
import { buildProcessTree } from '../lib/processes';
import { compareFiles, comparePeriods, numericFields, type Change, type Comparison } from '../lib/series';
import { buildRdpSessions, buildSessions } from '../lib/sessions';
import { computeStats, type StatRow } from '../lib/stats';
import { LV_SHORT, type LogEntry } from '../lib/types';
import { hasSecurity, summarizeSecurity } from '../lib/winSecurity';
import { FieldChart } from './FieldChart';
import { IconClose } from './Icons';
import { ProcessesTab, SecurityTab, SessionsTab } from './StatsWindows';
import { loadViewerPrefs, saveViewerPref } from './viewerPrefs';

export interface StatsActions {
  /** Filtre sur une valeur fréquente. */
  pick: (row: StatRow) => void;
  /** Recherche les messages de même forme que l'exemple. */
  similar: (sample: LogEntry) => void;
  /** Suit un identifiant (session). */
  follow: (id: string) => void;
  /** Ne garde que ces ID d'événement, avec une recherche facultative. */
  events: (ids: string[], term?: string) => void;
  /** Montre une entrée dans son contexte, hors filtres. */
  open: (id: number) => void;
}

interface Props {
  data: LoadedData;
  /** Entrées qui passent les filtres. */
  filtered: LogEntry[];
  keys: ReadonlySet<string>;
  /** Période choisie sur la frise. */
  period: [number, number] | null;
  /** Bornes de la frise. */
  tMin: number;
  tMax: number;
  act: StatsActions;
  onClose: () => void;
}

const TABS = ['overview', 'chart', 'compare', 'sessions', 'security', 'processes'] as const;
export type StatsTab = typeof TABS[number];

function NovelList({ title, rows, empty, onPick }: { title: string; rows: Novel[]; empty?: string; onPick: (e: LogEntry) => void }) {
  const { t } = usePrefs();
  return (
    <section className="section" aria-label={title}>
      <span className="lbl">{title}</span>
      {rows.length === 0 && empty && <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{empty}</span>}
      <div className="bars">
        {rows.map((r) => (
          <button key={r.sample.id} type="button" className="bar" title={t.stats.filter(r.text)} onClick={() => onPick(r.sample)}>
            <span className={'lv lv-' + r.sample.lv} style={{ position: 'relative', flex: 'none' }}>{LV_SHORT[r.sample.lv]}</span>
            <span className="bar-label">{r.text}</span>
            <span className="bar-count">{t.stats.seen(r.count)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function OverviewTab({ data, filtered, keys, period, act }: Pick<Props, 'data' | 'filtered' | 'keys' | 'period' | 'act'>) {
  const { t } = usePrefs();
  const E = data.entries;
  const facets = useMemo(() => computeStats(filtered, keys), [filtered, keys]);
  const fresh = useMemo(() => (period ? newInPeriod(E, period[0], period[1]) : null), [E, period]);
  const rare = useMemo(() => rareMessages(filtered), [filtered]);
  return (
    <>
      {fresh === null
        ? <NovelList title={t.stats.fresh} rows={[]} empty={t.stats.freshHint} onPick={act.similar} />
        : <NovelList title={t.stats.fresh} rows={fresh} empty={t.stats.freshNone} onPick={act.similar} />}
      {rare.length > 0 && <NovelList title={t.stats.rare} rows={rare} onPick={act.similar} />}
      <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{t.stats.intro(fmtNum(filtered.length))}</p>
      {facets.map((f) => {
        const max = f.rows[0]?.count || 1;
        return (
          <section key={f.id} className="section" aria-label={f.field ?? t.stats.facets[f.id]}>
            <div className="section-head">
              <span className={f.field ? 'lbl mono' : 'lbl'} style={f.field ? { textTransform: 'none', letterSpacing: 0, fontSize: 12.5 } : undefined}>{f.field ?? t.stats.facets[f.id]}</span>
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{t.stats.distinct(fmtNum(f.distinct))}</span>
            </div>
            <div className="bars">
              {f.rows.map((r) => (
                <button key={r.value} type="button" className="bar" title={t.stats.filter(r.value)} onClick={() => act.pick(r)}>
                  <span className="bar-fill" style={{ width: Math.max(1.5, (r.count / max) * 100) + '%' }} />
                  <span className="bar-label">{r.value}</span>
                  <span className="bar-count">{fmtNum(r.count)}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function CompareTab({ data, period, files, act }: Pick<Props, 'data' | 'period' | 'act'> & { files: string[] }) {
  const { t } = usePrefs();
  const E = data.entries;
  const [fileA, setFileA] = useState('');
  const [fileB, setFileB] = useState('');
  const a = files.includes(fileA) ? fileA : files[0];
  const b = files.includes(fileB) ? fileB : files[1];
  // null : rien ne précède la période choisie
  const periods = useMemo(() => (period ? comparePeriods(E, period, data.tMin) : undefined), [E, period, data.tMin]);
  const byFile = useMemo(() => (files.length > 1 && a && b && a !== b ? compareFiles(E, a, b) : null), [E, files, a, b]);
  const changes = (c: Comparison) => {
    const row = (x: Change) => (
      <button key={x.sample.id} type="button" className="cmp-row" title={t.stats.filter(x.text)} onClick={() => act.similar(x.sample)}>
        <span className="txt">{x.text}</span>
        <span className="chg">{x.before === 0 ? t.compare.isNew + ' · ' : ''}{t.compare.change(fmtNum(x.before), '')}<b>{fmtNum(x.after)}</b></span>
      </button>
    );
    if (!c.up.length && !c.down.length) return <span className="muted" style={{ fontSize: 13 }}>{t.compare.none}</span>;
    return (
      <>
        {c.up.length > 0 && <><span className="cmp-sub">{t.compare.up}</span><div className="bars">{c.up.map(row)}</div></>}
        {c.down.length > 0 && <><span className="cmp-sub">{t.compare.down}</span><div className="bars">{c.down.map(row)}</div></>}
      </>
    );
  };
  return (
    <>
      <section className="section" aria-label={t.compare.periods}>
        <span className="lbl">{t.compare.periods}</span>
        {periods === undefined
          ? <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{t.compare.hint}</span>
          : periods === null
            ? <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{t.compare.noBefore}</span>
            : <><span className="muted" style={{ fontSize: 13 }}>{t.compare.periodsIntro(fmtNum(periods.totalBefore), fmtNum(periods.totalAfter))}</span>{changes(periods)}</>}
      </section>
      {files.length > 1 && (
        <section className="section" aria-label={t.compare.files}>
          <span className="lbl">{t.compare.files}</span>
          <div className="chart-controls">
            <label><span className="sr">{t.compare.fileA}</span>
              <select className="field" value={a} onChange={(e) => setFileA(e.target.value)}>{files.map((f) => <option key={f} value={f}>{f}</option>)}</select>
            </label>
            <label><span className="sr">{t.compare.fileB}</span>
              <select className="field" value={b} onChange={(e) => setFileB(e.target.value)}>{files.map((f) => <option key={f} value={f}>{f}</option>)}</select>
            </label>
          </div>
          {byFile ? changes(byFile) : null}
        </section>
      )}
    </>
  );
}

export function StatsPanel({ data, filtered, keys, period, tMin, tMax, act, onClose }: Props) {
  const { t } = usePrefs();
  const uid = useId();
  const E = data.entries;
  const win = !!data.fmt.windows;
  const [wanted, setWanted] = useState<string>(() => loadViewerPrefs().statsTab ?? 'overview');

  // Ce qui décide de la présence des onglets ; les calculs détaillés sont faits par l'onglet ouvert
  const hasChart = useMemo(() => numericFields(filtered, keys).length > 0, [filtered, keys]);
  const files = useMemo(() => (data.merged ? [...new Set(E.map((e) => e.file || ''))].filter(Boolean) : []), [E, data.merged]);
  const sessions = useMemo(() => (win ? buildSessions(E) : []), [E, win]);
  const rdp = useMemo(() => (win ? buildRdpSessions(E) : []), [E, win]);
  const tree = useMemo(() => (win ? buildProcessTree(E) : { roots: [], total: 0 }), [E, win]);
  // Le résumé de sécurité porte sur la période choisie, quels que soient les autres filtres
  const scope = useMemo(() => (period ? E.filter((e) => e.time !== null && e.time >= period[0] && e.time < period[1]) : E), [E, period]);
  const security = useMemo(() => (win ? summarizeSecurity(scope) : null), [scope, win]);
  const anySecurity = useMemo(() => win && (period ? hasSecurity(summarizeSecurity(E)) : !!security && hasSecurity(security)), [E, win, period, security]);

  const available: Record<StatsTab, boolean> = {
    overview: true,
    chart: hasChart,
    compare: data.tMax > data.tMin || files.length > 1,
    sessions: sessions.length > 0 || rdp.length > 0,
    security: anySecurity,
    processes: tree.total > 0,
  };
  const tabs = TABS.filter((id) => available[id]);
  const tab: StatsTab = tabs.includes(wanted as StatsTab) ? wanted as StatsTab : 'overview';
  const select = (id: StatsTab) => { setWanted(id); saveViewerPref('statsTab', id); };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.indexOf(tab);
    const j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    select(tabs[j]);
    document.getElementById(uid + tabs[j])?.focus();
  };

  return (
    <>
      <div className="side-head">
        <span style={{ flex: 1, fontWeight: 600, color: 'var(--text-strong)' }}>{t.stats.title}</span>
        <button className="icon-btn" type="button" aria-label={t.detail.close} title={t.detail.close} onClick={onClose}><IconClose size={18} /></button>
      </div>
      {tabs.length > 1 && (
        <div className="stabs" role="tablist" aria-label={t.stats.tabsAria}>
          {tabs.map((id) => (
            <button key={id} id={uid + id} type="button" role="tab" aria-selected={id === tab} aria-controls={uid + 'panel'} tabIndex={id === tab ? 0 : -1}
              onClick={() => select(id)} onKeyDown={onKey}>{t.stats.tabs[id]}</button>
          ))}
        </div>
      )}
      <div className="side-body" id={uid + 'panel'} role={tabs.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tabs.length > 1 ? uid + tab : undefined}>
        {tab === 'overview' && <OverviewTab data={data} filtered={filtered} keys={keys} period={period} act={act} />}
        {tab === 'chart' && <FieldChart entries={filtered} keys={keys} tMin={period ? period[0] : tMin} tMax={period ? period[1] : tMax} />}
        {tab === 'compare' && <CompareTab data={data} period={period} files={files} act={act} />}
        {tab === 'sessions' && <SessionsTab sessions={sessions} rdp={rdp} act={act} />}
        {tab === 'security' && security && <SecurityTab summary={security} scoped={!!period} act={act} />}
        {tab === 'processes' && <ProcessesTab tree={tree} act={act} />}
      </div>
    </>
  );
}
