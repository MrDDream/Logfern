// Panneau « Statistiques » : valeurs les plus fréquentes des entrées filtrées, cliquables pour filtrer.

import { usePrefs } from '../prefs';
import { useMemo, useState, type ReactNode } from 'react';
import type { Change, Comparison } from '../lib/series';
import { fmtDuration, fmtFull, fmtNum } from '../lib/format';
import type { Session } from '../lib/sessions';
import { winValueLabel } from '../lib/winEvents';
import type { Facet, StatRow } from '../lib/stats';
import type { Novel } from '../lib/incidents';
import type { LogEntry } from '../lib/types';
import { IconClose } from './Icons';

interface Props {
  facets: Facet[];
  total: number;
  onPick: (facet: Facet, row: StatRow) => void;
  /** Messages apparus dans la période choisie (null : aucune période choisie). */
  fresh: Novel[] | null;
  rare: Novel[];
  onPickMessage: (sample: LogEntry) => void;
  /** Sessions utilisateur Windows (liste vide hors journaux de sécurité). */
  sessions: Session[];
  onFollowSession: (s: Session) => void;
  /** Graphique d'un champ numérique (rendu par le lecteur). */
  chart: ReactNode;
  /** Comparaison avec la période précédente : undefined sans période choisie, null si rien ne la précède. */
  periods: Comparison | null | undefined;
  /** Fichiers de la vue fusionnée (vide ailleurs) et comparaison de deux d'entre eux. */
  files: string[];
  compareFiles: (a: string, b: string) => Comparison;
  onClose: () => void;
}

/** Nombre maximal de sessions listées. */
const MAX_SESSIONS = 40;

export function StatsPanel({ facets, total, onPick, fresh, rare, onPickMessage, sessions, onFollowSession, chart, periods, files, compareFiles, onClose }: Props) {
  const { prefs, t } = usePrefs();
  const [fileA, setFileA] = useState('');
  const [fileB, setFileB] = useState('');
  const a = files.includes(fileA) ? fileA : files[0];
  const b = files.includes(fileB) ? fileB : files[1];
  const byFile = useMemo(() => (files.length > 1 && a && b && a !== b ? compareFiles(a, b) : null), [files, a, b, compareFiles]);
  const changes = (c: Comparison) => {
    const row = (x: Change) => (
      <button key={x.sample.id} type="button" className="cmp-row" title={t.stats.filter(x.text)} onClick={() => onPickMessage(x.sample)}>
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
  const [allSessions, setAllSessions] = useState(false);
  const listed = (allSessions ? sessions : sessions.filter((x) => x.human)).slice(-MAX_SESSIONS).reverse();
  const novel = (title: string, rows: Novel[], empty?: string) => (
    <section className="section" aria-label={title}>
      <span className="lbl">{title}</span>
      {rows.length === 0 && empty && <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{empty}</span>}
      <div className="bars">
        {rows.map((r) => (
          <button key={r.sample.id} type="button" className="bar" title={t.stats.filter(r.text)} onClick={() => onPickMessage(r.sample)}>
            <span className={'lv lv-' + r.sample.lv} style={{ position: 'relative', flex: 'none' }}>{r.sample.lv === 'warn' ? 'WRN' : r.sample.lv === 'fatal' ? 'FTL' : r.sample.lv === 'error' ? 'ERR' : 'INF'}</span>
            <span className="bar-label">{r.text}</span>
            <span className="bar-count">{t.stats.seen(r.count)}</span>
          </button>
        ))}
      </div>
    </section>
  );
  return (
    <>
      <div className="side-head">
        <span style={{ flex: 1, fontWeight: 600, color: 'var(--text-strong)' }}>{t.stats.title}</span>
        <button className="icon-btn" type="button" aria-label={t.detail.close} title={t.detail.close} onClick={onClose}><IconClose size={18} /></button>
      </div>
      <div className="side-body">
        {chart}
        {periods !== undefined && (
          <section className="section" aria-label={t.compare.periods}>
            <span className="lbl">{t.compare.periods}</span>
            {periods === null
              ? <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{t.compare.noBefore}</span>
              : <><span className="muted" style={{ fontSize: 13 }}>{t.compare.periodsIntro(fmtNum(periods.totalBefore), fmtNum(periods.totalAfter))}</span>{changes(periods)}</>}
          </section>
        )}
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
        {sessions.length > 0 && (
          <section className="section" aria-label={t.stats.sessions}>
            <span className="lbl">{t.stats.sessions}</span>
            <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{t.stats.sessionsIntro(listed.length, allSessions ? sessions.length : sessions.filter((x) => x.human).length)}</span>
            <div className="sessions">
              {listed.map((x) => (
                <button key={x.entry.id} type="button" className="session" onClick={() => onFollowSession(x)}>
                  <b className="mono">{x.domain && x.domain !== '-' ? x.domain + '\\' : ''}{x.user || '—'}</b>
                  <span>{winValueLabel('LogonType', x.type, prefs.lang) || x.type}{x.ip ? ' · ' + t.stats.sessionFrom(x.ip) : x.workstation ? ' · ' + x.workstation : ''}</span>
                  <span className="muted">{x.start !== null ? fmtFull(x.start) : '—'}</span>
                  <span className={x.end === null ? 'open' : 'muted'}>{x.end !== null && x.start !== null ? fmtDuration(x.end - x.start) : t.stats.sessionOpen}</span>
                </button>
              ))}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={allSessions} onChange={(e) => setAllSessions(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--accent)' }} />
              {t.stats.sessionsAll}
            </label>
          </section>
        )}
        {fresh === null ? novel(t.stats.fresh, [], t.stats.freshHint) : novel(t.stats.fresh, fresh, t.stats.freshNone)}
        {rare.length > 0 && novel(t.stats.rare, rare)}
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{t.stats.intro(fmtNum(total))}</p>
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
                  <button key={r.value} type="button" className="bar" title={t.stats.filter(r.value)} onClick={() => onPick(f, r)}>
                    <span className="bar-fill" style={{ width: Math.max(1.5, (r.count / max) * 100) + '%' }} />
                    <span className="bar-label">{r.value}</span>
                    <span className="bar-count">{fmtNum(r.count)}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
