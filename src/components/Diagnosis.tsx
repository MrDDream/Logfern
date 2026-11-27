// Fiches de diagnostic : explication, vérifications et liens de recherche, plus la vue d'ensemble du fichier.

import { Fragment, useState } from 'react';
import { usePrefs } from '../prefs';
import { searchLinks, searchableMessage, type Issue, type Rule } from '../lib/diagnose';
import { fmtDuration, fmtFull, fmtNum } from '../lib/format';
import type { Incident } from '../lib/incidents';
import type { LogEntry } from '../lib/types';
import { CustomRules, type RuleDraft } from './CustomRules';
import { IconChevron, IconClose, IconCopy, IconDownload, IconExternal, IconPrinter, IconStethoscope } from './Icons';

/** Rend `du texte avec du code` en mettant les passages entre accents graves dans <code>. */
export function RichText({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/).map((p, i) => (p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : <Fragment key={i}>{p}</Fragment>))}</>;
}

function Links({ query, platform }: { query: string; platform: Rule['platform'] | null }) {
  const { prefs, t } = usePrefs();
  return (
    <div className="section">
      <span className="lbl">{t.diag.search}</span>
      <code style={{ alignSelf: 'flex-start' }}>{query}</code>
      <div className="links">
        {searchLinks(query, platform, prefs.lang).map((l) => (
          <a key={l.url} className="btn btn-sm" href={l.url} target="_blank" rel="noopener noreferrer" title={t.diag.searchNote}>
            {l.label}<IconExternal size={14} />
          </a>
        ))}
      </div>
    </div>
  );
}

export function RuleCard({ rule, entry }: { rule: Rule; entry: LogEntry | null }) {
  const { prefs, t } = usePrefs();
  const L = prefs.lang;
  return (
    <div className="diag">
      <h3>
        <span className={'sev sev-' + rule.severity}>{t.diag.severity[rule.severity]}</span>
        <span className="plat">{t.diag.platforms[rule.platform]}</span>
        {rule.title[L]}
      </h3>
      {rule.why[L] && (
        <div className="section">
          <span className="lbl">{t.diag.why}</span>
          <p>{rule.why[L]}</p>
        </div>
      )}
      {rule.steps[L].length > 0 && (
        <div className="section">
          <span className="lbl">{t.diag.steps}</span>
          <ol>{rule.steps[L].map((s, i) => <li key={i}><RichText text={s} /></li>)}</ol>
        </div>
      )}
      {entry && <Links query={rule.query(entry).trim() || searchableMessage(entry)} platform={rule.platform} />}
    </div>
  );
}

/** Section « Diagnostic » du panneau de détail. */
export function EntryDiagnosis({ entry, rules, onCreateRule }: { entry: LogEntry; rules: Rule[]; /** Ouvre le formulaire de règle personnelle, prérempli d'après cette ligne. */ onCreateRule: () => void }) {
  const { prefs, t } = usePrefs();
  const bad = entry.lv === 'fatal' || entry.lv === 'error' || entry.lv === 'warn';
  if (!rules.length && !bad) return null;
  // Replié par défaut : le titre indique déjà le problème reconnu
  return (
    <details className="section diag-fold">
      <summary className="lbl" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconChevron size={14} /><IconStethoscope size={15} />{t.diag.title}
        {rules.length > 0 && <span className="diag-hint">{rules.map((r) => r.title[prefs.lang]).join(' · ')}</span>}
      </summary>
      {rules.map((r) => <RuleCard key={r.id} rule={r} entry={entry} />)}
      {!rules.length && (
        <div className="diag">
          <p className="muted">{t.diag.noRule}</p>
          <Links query={searchableMessage(entry)} platform={entry.win ? 'windows' : null} />
          <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onCreateRule}>{t.rules.fromEntry}</button>
        </div>
      )}
    </details>
  );
}

interface PanelProps {
  issues: Issue[] | null;
  activeId: string | null;
  onShow: (issue: Issue) => void;
  onClose: () => void;
  onCopyReport: () => void;
  onDownloadReport: () => void;
  onPrintReport: () => void;
  /** Règle personnelle à créer (formulaire ouvert et prérempli). */
  ruleDraft: RuleDraft | null;
  onRuleSaved: (title: string) => void;
  incidents: Incident[];
  onShowPeriod: (inc: Incident) => void;
}

/** Vue d'ensemble des problèmes détectés dans le fichier. */
export function DiagnosticPanel({ issues, activeId, onShow, onClose, onCopyReport, onDownloadReport, onPrintReport, ruleDraft, onRuleSaved, incidents, onShowPeriod }: PanelProps) {
  const { prefs, t } = usePrefs();
  const [open, setOpen] = useState<string | null>(activeId);
  return (
    <>
      <div className="side-head">
        <IconStethoscope size={18} />
        <span style={{ flex: 1, fontWeight: 600, color: 'var(--text-strong)' }}>{t.diag.overviewTitle}</span>
        <button className="icon-btn" type="button" aria-label={t.detail.close} title={t.detail.close} onClick={onClose}><IconClose size={18} /></button>
      </div>
      <div className="side-body">
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{t.diag.overviewIntro}</p>
        {issues && issues.length > 0 && (
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={onCopyReport}><IconCopy size={15} />{t.report.copy}</button>
            <button type="button" className="btn btn-sm" onClick={onDownloadReport}><IconDownload size={15} />{t.report.download}</button>
            <button type="button" className="btn btn-sm" onClick={onPrintReport}><IconPrinter size={15} />{t.print.button}</button>
          </div>
        )}
        {incidents.length > 0 && (
          <section className="section" aria-label={t.diag.incidents}>
            <span className="lbl">{t.diag.incidents}</span>
            <span className="muted" style={{ fontSize: 13 }}>{t.diag.incidentsIntro}</span>
            {incidents.map((inc) => (
              <div key={inc.start} className="diag incident">
                <b style={{ color: 'var(--text-strong)' }}>{fmtFull(inc.start)} → {fmtFull(inc.end)}</b>
                <span>{t.diag.incident(fmtNum(inc.count), fmtDuration(Math.max(1000, inc.end - inc.start)))}{inc.sources.length ? ' · ' + inc.sources.map((s) => s.name).join(', ') : ''}</span>
                <ul>{inc.messages.map((m) => <li key={m.text}><span className="mono">{m.text}</span> <span className="muted">× {fmtNum(m.count)}</span></li>)}</ul>
                <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onShowPeriod(inc)}>{t.diag.showPeriod}</button>
              </div>
            ))}
          </section>
        )}
        {issues === null && <div className="spin" aria-hidden="true" />}
        {issues && !issues.length && <p style={{ margin: 0 }}>{t.diag.none}</p>}
        {issues?.map((is) => {
          const expanded = open === is.rule.id;
          return (
            <div key={is.rule.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="issue" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : is.rule.id)}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className={'sev sev-' + is.rule.severity}>{t.diag.severity[is.rule.severity]}</span>
                  <span className="plat">{t.diag.platforms[is.rule.platform]}</span>
                  <b style={{ color: 'var(--text-strong)', fontSize: 15 }}>{is.rule.title[prefs.lang]}</b>
                  <span style={{ marginLeft: 'auto', display: 'inline-flex', transform: expanded ? 'rotate(90deg)' : undefined }}><IconChevron size={16} /></span>
                </span>
                <span className="muted" style={{ fontSize: 13 }}>
                  {t.diag.occurrences(fmtNum(is.count), is.count)}
                  {is.first !== null && is.last !== null ? ' · ' + t.diag.span(fmtFull(is.first), fmtFull(is.last)) : ''}
                </span>
              </button>
              {expanded && (
                <>
                  <button type="button" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onShow(is)}>{t.diag.showEntries}</button>
                  <RuleCard rule={is.rule} entry={is.sample} />
                </>
              )}
            </div>
          );
        })}
        {/* La clé rouvre le formulaire, prérempli, à chaque nouvelle demande de création */}
        <CustomRules key={ruleDraft ? JSON.stringify(ruleDraft) : 'none'} draft={ruleDraft} onSaved={onRuleSaved} />
      </div>
    </>
  );
}
