// Aide intégrée : raccourcis clavier et fonctions à connaître (touche « ? »), et visite guidée qui
// met en évidence, une à une, les zones principales du lecteur.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePrefs } from '../prefs';
import type { Release } from '../whatsnew';
import { IconClose } from './Icons';

/** Fenêtre d'aide. */
/** Fenêtre « Nouveautés » : les versions données, de la plus récente à la plus ancienne. */
export function WhatsNewDialog({ releases, onClose }: { releases: Release[]; onClose: () => void }) {
  const { prefs, t } = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel modal help-dialog" role="dialog" aria-modal="true" aria-labelledby="news-title" tabIndex={-1} ref={box}>
        <div className="side-head">
          <b id="news-title" style={{ flex: 1, fontSize: 16, color: 'var(--text-strong)' }}>{t.news.title}</b>
          <button className="icon-btn" type="button" aria-label={t.help.close} title={t.help.close} onClick={onClose}><IconClose size={18} /></button>
        </div>
        <div className="help-body">
          {releases.map((r) => (
            <section key={r.version} className="section" aria-label={t.news.version(r.version)}>
              <span className="lbl">{t.news.version(r.version)}</span>
              <ul className="tips">{r.items.map((it) => <li key={it.en}>{it[prefs.lang]}</li>)}</ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HelpDialog({ onClose, onTour, onNews }: { onClose: () => void; onTour: (() => void) | null; onNews: () => void }) {
  const { t } = usePrefs();
  const H = t.help;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel modal help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" tabIndex={-1} ref={box}>
        <div className="side-head">
          <b id="help-title" style={{ flex: 1, fontSize: 16, color: 'var(--text-strong)' }}>{H.title}</b>
          <button className="icon-btn" type="button" aria-label={H.close} title={H.close} onClick={onClose}><IconClose size={18} /></button>
        </div>
        <div className="help-body">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onTour && <button type="button" className="btn btn-primary btn-sm" onClick={onTour}>{H.startTour}</button>}
            <button type="button" className="btn btn-sm" onClick={onNews}>{t.news.title}</button>
          </div>
          <section className="section" aria-label={H.shortcuts}>
            <span className="lbl">{H.shortcuts}</span>
            <dl className="keys">
              {H.keys.map(([keys, text]) => (
                <div key={text}><dt>{keys.split(' ').map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{text}</dd></div>
              ))}
            </dl>
          </section>
          <section className="section" aria-label={H.tips}>
            <span className="lbl">{H.tips}</span>
            <ul className="tips">{H.tipList.map(([title, text]) => <li key={title}><b>{title}</b> — {text}</li>)}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}

/** Zones présentées par la visite, dans l'onglet affiché. */
const TARGETS = ['.tabs-wrap', '.tabpane:not([hidden]) .toolbar .searchbox', '.tabpane:not([hidden]) .filters', '.tabpane:not([hidden]) .histpanel', '.tabpane:not([hidden]) .listpanel', '.viewer-actions'];

/** Visite guidée : un cadre entoure la zone présentée, une carte l'explique. */
export function Tour({ onEnd }: { onEnd: () => void }) {
  const { t } = usePrefs();
  const H = t.help;
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const steps = H.tour;
  const last = i === steps.length - 1;

  useLayoutEffect(() => {
    const place = () => {
      const el = document.querySelector(TARGETS[i]);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [i]);
  useEffect(() => { card.current?.focus(); }, [i]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onEnd(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (last) onEnd(); else setI(i + 1); }
      else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); e.stopPropagation(); setI(i - 1); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [i, last, onEnd]);

  const pad = 6;
  // La carte se place sous la zone, ou au-dessus s'il n'y a pas la place
  const below = rect ? rect.bottom + 230 < window.innerHeight : true;
  const top = rect ? (below ? rect.bottom + pad + 10 : Math.max(12, rect.top - pad - 10)) : window.innerHeight / 3;
  const left = rect ? Math.min(Math.max(12, rect.left), window.innerWidth - 392) : Math.max(12, window.innerWidth / 2 - 190);
  return (
    <div className="tour-back">
      {rect && <div className="tour-spot" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: Math.min(rect.height, window.innerHeight - rect.top) + pad * 2 }} />}
      <div className="panel tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1} ref={card}
        style={{ left, top, transform: rect && !below ? 'translateY(-100%)' : undefined }}>
        <span className="lbl">{H.step(i + 1, steps.length)}</span>
        <b id="tour-title" style={{ fontSize: 15.5, color: 'var(--text-strong)' }}>{steps[i][0]}</b>
        <span style={{ lineHeight: 1.55 }}>{steps[i][1]}</span>
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          {i > 0 && <button type="button" className="btn btn-sm" onClick={() => setI(i - 1)}>{H.prev}</button>}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => (last ? onEnd() : setI(i + 1))}>{last ? H.done : H.next}</button>
          {!last && <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={onEnd}>{H.skip}</button>}
        </div>
      </div>
    </div>
  );
}
