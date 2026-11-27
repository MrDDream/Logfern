// Liste des entrées : bandeaux de suivi et de contexte, lignes (défilement virtuel ou pagination), pied de liste.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { usePrefs } from '../prefs';
import { diagnose } from '../lib/diagnose';
import { displayMsg } from '../lib/display';
import { escapeRe, fmtClock, fmtClockD, fmtDelta, fmtDuration, fmtFull, fmtNum } from '../lib/format';
import type { LoadedData } from '../lib/load';
import { highlight } from '../lib/parse';
import { LV_SHORT, PAGE, type LogEntry } from '../lib/types';
import type { View } from '../lib/view';
import { useSaved } from '../saved';
import { IconContext, IconPin, IconRoute, IconSearchEmpty, IconStethoscope } from './Icons';
import type { FilterState } from './useFilters';
import { useVirtual } from './useVirtual';
import { loadViewerPrefs, saveViewerPref } from './viewerPrefs';

const SEV_COLOR = { high: 'var(--sev-high)', medium: 'var(--sev-medium)', low: 'var(--sev-low)' };

interface Props {
  data: LoadedData;
  view: View;
  /** Lignes à afficher : résultats filtrés, ou voisinage de la ligne en vue « contexte ». */
  full: LogEntry[];
  /** Ligne au centre de la vue « contexte ». */
  ctx: LogEntry | null;
  f: FilterState;
  wrap: boolean;
  newest: boolean;
  multiDay: boolean;
  /** Suivi en direct : à chaque relecture du fichier, aller aux lignes les plus récentes. */
  live: boolean;
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Identifiant de la ligne à rendre visible au prochain rendu (remis à null une fois fait). */
  scrollRef: RefObject<number | null>;
  onWiden: () => void;
  onBack: () => void;
}

export function LogList({ data, view, full, ctx, f, wrap, newest, multiDay, live, selectedId, onSelect, scrollRef, onWiden, onBack }: Props) {
  const { prefs: ui, t } = usePrefs();
  const L = ui.lang;
  const V = t.viewer;
  const E = data.entries;
  const saved = useSaved();
  const listEl = useRef<HTMLDivElement>(null);
  const [srcW, setSrcW] = useState(() => loadViewerPrefs().srcW ?? 210);
  const scrollTries = useRef(0);
  const [, setScrollRetry] = useState(0);

  // Surlignages personnalisés : première règle dont le texte figure dans la ligne
  const marks = useMemo(() => saved.highlights.map((h) => ({ re: new RegExp(escapeRe(h.text), 'i'), color: h.color })), [saved.highlights]);
  const filteredSet = useMemo(() => (ctx ? new Set(view.filtered.map((e) => e.id)) : null), [view, ctx]);

  // Défilement continu quand la mise en page est mesurable ; sinon on garde la pagination.
  const virt = useVirtual(listEl, full.length, wrap, [ui.density, ui.textSize, ui.font, ui.delta, ui.lineNumbers, srcW].join('|'), full);
  let list = full;
  let remaining = 0;
  if (!virt.active && !ctx) { remaining = full.length - f.limit; list = full.slice(0, f.limit); }
  const hasMore = remaining > 0;
  const windowed = virt.active ? list.slice(virt.start, virt.end) : list;
  const offset = virt.active ? virt.start : 0;
  // Colonnes de la grille : n°, heure, écart, niveau, fichier, source, message
  const cols = [ui.lineNumbers && '64px', multiDay ? '156px' : '112px', ui.delta && '86px', '50px', data.merged && 'minmax(0, 150px)', 'minmax(0, ' + srcW + 'px)', 'minmax(0, 1fr)'].filter(Boolean).join(' ');
  // Un écart est « grand » s'il dépasse nettement l'intervalle moyen entre deux lignes
  const gapBig = Math.max(1000, (20 * (data.tMax - data.tMin)) / Math.max(1, view.filtered.length));
  const hl = view.re ? new RegExp(view.re.source, 'gi') : null;

  // Largeur de la colonne Source, réglable à la souris depuis l'en-tête de la liste
  const startColResize = (e: RPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = srcW;
    let w = w0;
    const move = (ev: PointerEvent) => { w = Math.min(600, Math.max(70, w0 + ev.clientX - x0)); setSrcW(w); };
    const up = () => { saveViewerPref('srcW', w); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Suivi en direct : quand le fichier est relu, aller aux lignes les plus récentes
  const prevEntries = useRef(E);
  useEffect(() => {
    if (prevEntries.current === E) return;
    prevEntries.current = E;
    if (live && full.length && !ctx) scrollRef.current = (newest ? full[0] : full[full.length - 1]).id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [E]);

  // Nouveaux résultats : retour en haut de la liste
  useEffect(() => { if (listEl.current) listEl.current.scrollTop = 0; }, [full]);

  // Fait défiler jusqu'à la ligne ciblée après rendu
  useEffect(() => {
    const id = scrollRef.current;
    if (id === null) return;
    if (virt.active) {
      const idx = list.findIndex((e) => e.id === id);
      if (idx < 0) { scrollRef.current = null; return; }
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
    scrollRef.current = null;
    if (el) { if (!virt.active) el.scrollIntoView({ block: 'nearest' }); el.focus({ preventScroll: true }); }
  });

  // Durée couverte par l'identifiant suivi, entre sa première et sa dernière entrée datée
  const followBar = () => {
    const times = view.filtered.filter((e) => e.time !== null).map((e) => e.time!);
    const dur = times.length > 1 ? fmtDuration(Math.max(...times) - Math.min(...times)) : null;
    const id = f.follow!;
    return (
      <div className="ctxbar">
        <IconRoute stroke="var(--accent)" />
        <span style={{ flex: '1 1 240px' }}>
          {V.following(id.length > 40 ? id.slice(0, 40) + '…' : id, V.entries(fmtNum(view.filtered.length), view.filtered.length), dur)}
          {!data.merged && ' ' + V.followHint}
        </span>
        <button className="btn btn-sm" type="button" onClick={() => f.setFollow(null, true)}>{V.stopFollow}</button>
      </div>
    );
  };

  return (
    <section className="panel listpanel" aria-label={V.listAria}>
      {f.follow && !ctx && followBar()}
      {ctx && (
        <div className="ctxbar">
          <IconContext stroke="var(--accent)" />
          <span style={{ flex: '1 1 240px' }}>{V.context(ctx.n, fmtNum(list.length))}</span>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onWiden}>{V.widen}</button>
          <button className="btn btn-sm" type="button" onClick={onBack}>{V.back}</button>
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
          // Marque de diagnostic : alertes et erreurs reconnues ; une règle personnelle vaut pour tous les niveaux
          const found = diagnose(e);
          const rule = e.lv === 'fatal' || e.lv === 'error' || e.lv === 'warn' ? found[0] : found.find((r) => r.platform === 'custom');
          const mark = marks.length ? marks.find((m) => m.re.test(e.raw)) : undefined;
          const note = f.notes.get(e.id);
          let cls = 'row r-' + e.lv + ((offset + k) % 2 ? '' : ' alt') + (mark ? ' hl hl-' + mark.color : '') + (selectedId === e.id ? ' sel' : '');
          if (ctx) { if (e.id === ctx.id) cls += ' ctx-target'; else if (!filteredSet?.has(e.id)) cls += ' dim'; }
          // Écart avec la ligne affichée juste au-dessus
          const prev = ui.delta && offset + k > 0 ? list[offset + k - 1] : null;
          const d = prev && prev.time !== null && e.time !== null ? Math.abs(e.time - prev.time) : null;
          return (
            <button key={e.id} type="button" data-row={e.id} data-idx={offset + k} className={cls}
              onClick={() => onSelect(e.id)}
              title={e.time !== null ? fmtFull(e.time, e.timeOnly) : V.noTime}>
              {ui.lineNumbers && <span className="c-n">{e.n}</span>}
              <span className="c-t">{e.time !== null ? (multiDay ? fmtClockD(e.time) : fmtClock(e.time)) : '—'}</span>
              {ui.delta && <span className={'c-d' + (d !== null && d >= gapBig ? ' big' : '')}>{d === null ? '' : fmtDelta(d)}</span>}
              <span><span className={'lv lv-' + e.lv} aria-label={t.levels[e.lv]}>{LV_SHORT[e.lv]}</span></span>
              {data.merged && <span className="c-f" title={e.file}>{e.file}</span>}
              <span className="c-s">{e.source || ''}</span>
              <span className="c-m">
                {note !== undefined && <span className="pin-mark" aria-hidden="true" title={note || V.pinned}><IconPin size={13} />{note ? <span className="pin-note">{note}</span> : null}</span>}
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
            <button className="btn" type="button" onClick={f.reset}>{V.clearAll}</button>
          </div>
        )}
        {hasMore && (
          <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}>
            <button className="btn" type="button" onClick={() => f.setLimit(f.limit + PAGE * 2)}>{V.more(fmtNum(Math.min(PAGE * 2, remaining)), fmtNum(remaining))}</button>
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
  );
}
