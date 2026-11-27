// Règles de diagnostic personnelles : liste et formulaire d'ajout, dans le panneau Diagnostic.

import { useEffect, useRef, useState } from 'react';
import { usePrefs } from '../prefs';
import { customRuleId, sanitizeRule, type CustomRuleDef, type Severity } from '../lib/diagnose';
import { savedActions, useSaved } from '../saved';
import { IconClose } from './Icons';

/** Valeurs proposées à l'ouverture du formulaire (règle créée à partir d'une ligne). */
export type RuleDraft = Partial<Pick<CustomRuleDef, 'title' | 'pattern' | 'eventId'>>;

const EMPTY = { title: '', pattern: '', regex: false, eventId: '', severity: 'medium' as Severity, why: '', steps: '' };

export function CustomRules({ draft, onSaved }: { draft: RuleDraft | null; onSaved: (title: string) => void }) {
  const { t } = usePrefs();
  const R = t.rules;
  const saved = useSaved();
  const [open, setOpen] = useState(!!draft);
  const [form, setForm] = useState({ ...EMPTY, ...draft });
  const [error, setError] = useState('');
  // Le formulaire est en bas du panneau : on l'amène à l'écran quand il s'ouvre
  const formEl = useRef<HTMLFormElement>(null);
  useEffect(() => { if (open) formEl.current?.scrollIntoView?.({ block: 'nearest' }); }, [open]);
  const set = (patch: Partial<typeof EMPTY>) => { setForm({ ...form, ...patch }); setError(''); };

  const submit = () => {
    const def = sanitizeRule({ ...form, id: customRuleId(form.title), steps: form.steps.split('\n') });
    if (!def) {
      let bad = false;
      if (form.regex) { try { new RegExp(form.pattern); } catch { bad = true; } }
      setError(bad ? R.badRegex : R.needOne);
      return;
    }
    savedActions.saveRule(def);
    setForm(EMPTY);
    setOpen(false);
    onSaved(def.title);
  };

  return (
    <section className="section" aria-label={R.title}>
      <div className="section-head">
        <span className="lbl">{R.title}</span>
        {!open && <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>{R.add}</button>}
      </div>
      <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{R.intro}</span>
      {saved.rules.map((r) => (
        <div key={r.id} className="saved-row">
          <span className="fv" style={{ cursor: 'default' }}>
            <b>{r.title}</b>
            <span className="mono muted">{[r.eventId && 'ID ' + r.eventId, r.pattern && (r.regex ? '/' + r.pattern + '/' : '"' + r.pattern + '"')].filter(Boolean).join(' · ')}</span>
          </span>
          <button type="button" className="fv-x" onClick={() => savedActions.removeRule(r.id)} aria-label={R.remove(r.title)} title={R.remove(r.title)}><IconClose size={14} /></button>
        </div>
      ))}
      {open && (
        <form ref={formEl} className="rule-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label><span className="lbl">{R.name}</span>
            <input className="field" type="text" value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} aria-required="true" /></label>
          <label><span className="lbl">{R.pattern}</span>
            <input className="field mono" type="text" value={form.pattern} onChange={(e) => set({ pattern: e.target.value })} maxLength={400} spellCheck={false} /></label>
          <div className="rule-row">
            <label className="check"><input type="checkbox" checked={form.regex} onChange={(e) => set({ regex: e.target.checked })} />{R.regex}</label>
            <label><span className="lbl">{R.eventId}</span>
              <input className="field mono" type="text" inputMode="numeric" value={form.eventId} onChange={(e) => set({ eventId: e.target.value.replace(/\D/g, '') })} maxLength={6} size={8} /></label>
            <label><span className="lbl">{R.severity}</span>
              <select className="field" value={form.severity} onChange={(e) => set({ severity: e.target.value as Severity })}>
                {(['high', 'medium', 'low'] as Severity[]).map((s) => <option key={s} value={s}>{t.diag.severity[s]}</option>)}
              </select></label>
          </div>
          <label><span className="lbl">{t.diag.why}</span>
            <textarea className="field" rows={2} value={form.why} onChange={(e) => set({ why: e.target.value })} maxLength={1200} /></label>
          <label><span className="lbl">{R.steps}</span>
            <textarea className="field" rows={3} value={form.steps} onChange={(e) => set({ steps: e.target.value })} /></label>
          {error && <span role="alert" className="alert" style={{ fontSize: 13 }}>{error}</span>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn-primary btn-sm">{R.save}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOpen(false); setError(''); }}>{t.home.cancel}</button>
          </div>
        </form>
      )}
    </section>
  );
}
