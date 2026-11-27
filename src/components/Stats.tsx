// Panneau « Statistiques » : valeurs les plus fréquentes des entrées filtrées, cliquables pour filtrer.

import { usePrefs } from '../prefs';
import { fmtNum } from '../lib/format';
import type { Facet, StatRow } from '../lib/stats';
import { IconClose } from './Icons';

interface Props {
  facets: Facet[];
  total: number;
  onPick: (facet: Facet, row: StatRow) => void;
  onClose: () => void;
}

export function StatsPanel({ facets, total, onPick, onClose }: Props) {
  const { t } = usePrefs();
  return (
    <>
      <div className="side-head">
        <span style={{ flex: 1, fontWeight: 600, color: 'var(--text-strong)' }}>{t.stats.title}</span>
        <button className="icon-btn" type="button" aria-label={t.detail.close} title={t.detail.close} onClick={onClose}><IconClose size={18} /></button>
      </div>
      <div className="side-body">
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
