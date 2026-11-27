// Panneau « Statistiques » : valeurs les plus fréquentes des entrées filtrées, cliquables pour filtrer.

import { usePrefs } from '../prefs';
import { fmtNum } from '../lib/format';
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
  onClose: () => void;
}

export function StatsPanel({ facets, total, onPick, fresh, rare, onPickMessage, onClose }: Props) {
  const { t } = usePrefs();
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
