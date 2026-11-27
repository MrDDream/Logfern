// Onglets du panneau Statistiques propres aux journaux Windows : sessions, résumé de sécurité, arbre des processus.

import { useMemo, useState } from 'react';
import { usePrefs } from '../prefs';
import { fmtDuration, fmtFull, fmtNum } from '../lib/format';
import { flattenTree, type Proc, type ProcessTree } from '../lib/processes';
import { quote } from '../lib/query';
import type { RdpSession, Session } from '../lib/sessions';
import { winEventLabel, winValueLabel } from '../lib/winEvents';
import type { SecuritySummary, Tally } from '../lib/winSecurity';
import { IconChevron } from './Icons';
import type { StatsActions } from './Stats';

/** Nombre maximal de sessions listées. */
const MAX_SESSIONS = 40;

export function SessionsTab({ sessions, rdp, act }: { sessions: Session[]; rdp: RdpSession[]; act: StatsActions }) {
  const { prefs, t } = usePrefs();
  const S = t.stats;
  const [all, setAll] = useState(false);
  const humans = useMemo(() => sessions.filter((x) => x.human), [sessions]);
  const listed = (all ? sessions : humans).slice(-MAX_SESSIONS).reverse();
  const remote = rdp.slice(-MAX_SESSIONS).reverse();
  return (
    <>
      {sessions.length > 0 && (
        <section className="section" aria-label={S.sessions}>
          <span className="lbl">{S.sessions}</span>
          <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{S.sessionsIntro(listed.length, all ? sessions.length : humans.length)}</span>
          <div className="sessions">
            {listed.map((x) => (
              <button key={x.entry.id} type="button" className="session" onClick={() => act.follow(x.logonId)}>
                <b className="mono">{x.domain && x.domain !== '-' ? x.domain + '\\' : ''}{x.user || '—'}</b>
                <span>{winValueLabel('LogonType', x.type, prefs.lang) || x.type}{x.ip ? ' · ' + S.sessionFrom(x.ip) : x.workstation ? ' · ' + x.workstation : ''}</span>
                <span className="muted">{x.start !== null ? fmtFull(x.start) : '—'}</span>
                <span className={x.end === null ? 'open' : 'muted'}>{x.end !== null && x.start !== null ? fmtDuration(x.end - x.start) : S.sessionOpen}</span>
              </button>
            ))}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--accent)' }} />
            {S.sessionsAll}
          </label>
        </section>
      )}
      {rdp.length > 0 && (
        <section className="section" aria-label={S.rdp}>
          <span className="lbl">{S.rdp}</span>
          <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{rdp[0].state === 'auth' ? S.rdpAuthOnly : S.rdpIntro(remote.length, rdp.length)}</span>
          <div className="sessions">
            {remote.map((x) => (
              <button key={x.entry.id} type="button" className="session" title={t.security.open} onClick={() => act.open(x.entry.id)}>
                <b className="mono">{x.user || '—'}</b>
                <span>{x.remote ? S.sessionFrom(x.address) : S.rdpConsole}{x.reconnects > 0 ? ' · ' + S.rdpReconnects(x.reconnects) : ''}</span>
                <span className="muted">{x.start !== null ? fmtFull(x.start) : '—'}</span>
                <span className={x.state === 'closed' || x.state === 'auth' ? 'muted' : 'open'}>
                  {x.end !== null && x.start !== null ? fmtDuration(x.end - x.start) + ' · ' : ''}{S.rdpStates[x.state]}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export function SecurityTab({ summary, scoped, act }: { summary: SecuritySummary; scoped: boolean; act: StatsActions }) {
  const { prefs, t } = usePrefs();
  const L = prefs.lang;
  const X = t.security;
  const fl = summary.failures;
  const tally = (title: string, rows: Tally[], term: (v: string) => string) => rows.length > 0 && (
    <>
      <span className="cmp-sub">{title}</span>
      <div className="bars">
        {rows.map((r) => (
          <button key={r.value} type="button" className="bar" title={t.stats.filter(r.value)} onClick={() => act.events(fl.ids, term(r.value))}>
            <span className="bar-fill" style={{ width: Math.max(1.5, (r.count / rows[0].count) * 100) + '%' }} />
            <span className="bar-label">{r.value}</span>
            <span className="bar-count">{fmtNum(r.count)}</span>
          </button>
        ))}
      </div>
    </>
  );
  return (
    <>
      <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{scoped ? X.scopePeriod : X.scopeAll}</p>
      <section className="section" aria-label={X.failures}>
        <div className="section-head">
          <span className="lbl">{X.failures}</span>
          {fl.total > 0 && <button type="button" className="btn btn-sm" onClick={() => act.events(fl.ids)}>{X.filter}</button>}
        </div>
        <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>
          {fl.total === 0 ? X.none : X.failuresIntro(fmtNum(fl.total), fl.first !== null ? fmtFull(fl.first) : null, fl.last !== null ? fmtFull(fl.last) : null)}
        </span>
        {tally(X.byUser, fl.byUser, (v) => 'TargetUserName:=' + quote(v))}
        {tally(X.byIp, fl.byIp, (v) => quote(v))}
        {fl.byReason.length > 0 && (
          <>
            <span className="cmp-sub">{X.byReason}</span>
            <div className="bars">
              {fl.byReason.map((r) => (
                <button key={r.eventId + r.code} type="button" className="bar" onClick={() => act.events([r.eventId], quote(r.code))}>
                  <span className="bar-fill" style={{ width: Math.max(1.5, (r.count / fl.byReason[0].count) * 100) + '%' }} />
                  <span className="bar-label">{winValueLabel('Status', r.code, L, r.eventId) || r.code}</span>
                  <span className="bar-count">{fmtNum(r.count)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      {summary.sections.map((sec) => (
        <section key={sec.id} className="section" aria-label={X.sections[sec.id]}>
          <div className="section-head">
            <span className="lbl">{X.sections[sec.id]}</span>
            <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{sec.items.length < sec.total ? X.showing(sec.items.length, fmtNum(sec.total)) : fmtNum(sec.total)}</span>
            <button type="button" className="btn btn-sm" onClick={() => act.events(sec.ids)}>{X.filter}</button>
          </div>
          <div className="sessions">
            {[...sec.items].reverse().map((it) => {
              const label = winEventLabel(it.entry.win!.id, it.entry.win!.provider, L) || 'ID ' + it.entry.win!.id;
              return (
                <button key={it.entry.id} type="button" className="session" title={X.open} onClick={() => act.open(it.entry.id)}>
                  <b className="mono">{it.target || label}</b>
                  <span>{it.target ? label : ''}{it.actor ? (it.target ? ' · ' : '') + X.by(it.actor) : ''}</span>
                  <span className="muted">{it.entry.time !== null ? fmtFull(it.entry.time) : '—'}</span>
                  <span className="muted" title={it.detail}>{it.detail}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

/** Tous les processus qui ont des enfants (pour « tout déplier »). */
function parents(tree: ProcessTree): Set<Proc> {
  const out = new Set<Proc>();
  const walk = (p: Proc) => { if (p.children.length) { out.add(p); p.children.forEach(walk); } };
  tree.roots.forEach(walk);
  return out;
}

export function ProcessesTab({ tree, act }: { tree: ProcessTree; act: StatsActions }) {
  const { t } = usePrefs();
  const P = t.processes;
  const [filter, setFilter] = useState('');
  // Petit arbre : tout est déplié d'emblée
  const [open, setOpen] = useState<ReadonlySet<Proc>>(() => (tree.total <= 200 ? parents(tree) : new Set()));
  const { rows, more } = useMemo(() => flattenTree(tree, (p) => open.has(p), filter), [tree, open, filter]);
  const toggle = (p: Proc) => { const next = new Set(open); if (next.has(p)) next.delete(p); else next.add(p); setOpen(next); };
  return (
    <>
      <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{P.intro(fmtNum(tree.total))}</p>
      <div className="ptree-tools">
        <input className="field" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={P.filter} aria-label={P.filter} spellCheck={false} />
        <button type="button" className="btn btn-sm" onClick={() => setOpen(parents(tree))}>{P.expandAll}</button>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(new Set())}>{P.collapseAll}</button>
      </div>
      <div className="ptree">
        {rows.map(({ proc: p, depth, below }) => (
          <div key={p.entry.id} className="pnode" style={{ paddingLeft: Math.min(depth, 12) * 20 }}>
            {p.children.length > 0 && !filter.trim()
              ? (
                <button type="button" className="mini ptoggle" aria-expanded={open.has(p)} aria-label={(open.has(p) ? P.collapse : P.expand) + ' ' + p.name} title={P.children(below)} onClick={() => toggle(p)}>
                  <span style={{ display: 'inline-flex', transform: open.has(p) ? 'rotate(90deg)' : undefined }}><IconChevron size={13} /></span>
                </button>
              )
              : <span className="ptoggle" aria-hidden="true" />}
            <button type="button" className="pmain" title={t.security.open} onClick={() => act.open(p.entry.id)}>
              <span className="phead">
                <b className="mono">{p.name}</b>
                <span className="muted mono">{p.pid}</span>
                {below > 0 && <span className="gcount">{P.children(below)}</span>}
                <span className="muted">{p.user}</span>
                <span className={p.end === null ? 'open' : 'muted'} style={{ marginLeft: 'auto' }}>
                  {p.start !== null && p.end !== null ? fmtDuration(p.end - p.start) : P.running}{p.exit && !/^0x0+$/i.test(p.exit) ? ' · ' + P.exit(p.exit) : ''}
                </span>
              </span>
              <span className="pcmd mono" title={p.cmd || p.image}>{p.cmd || p.image}</span>
              <span className="muted pmeta">{p.start !== null ? fmtFull(p.start) : '—'}{depth === 0 && p.parentImage ? ' · ' + P.parent(p.parentImage) : ''}</span>
            </button>
          </div>
        ))}
        {rows.length === 0 && <span className="muted" style={{ fontSize: 13 }}>{P.none}</span>}
        {more > 0 && <span className="muted" style={{ fontSize: 13 }}>{P.more(fmtNum(more))}</span>}
      </div>
    </>
  );
}
