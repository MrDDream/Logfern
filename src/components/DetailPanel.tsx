// Contenu du panneau latéral détaillant l'entrée sélectionnée.

import { useMemo, useState } from 'react';
import { usePrefs } from '../prefs';
import { flatten, type FlatField } from '../lib/parse';
import { fmtFull, fmtNum } from '../lib/format';
import { displayMsg } from '../lib/display';
import { foldStack, formatSql, prettyRaw } from '../lib/pretty';
import { isIdLike } from '../lib/incidents';
import { diagnose } from '../lib/diagnose';
import { winEventLabel, winValueLabel } from '../lib/winEvents';
import { LV_SHORT, type FileKind, type LogEntry } from '../lib/types';
import type { GroupInfo } from '../lib/view';
import { EntryDiagnosis } from './Diagnosis';
import { IconClose, IconContext, IconCopy, IconDown, IconFilter, IconMinus, IconPin, IconRoute, IconSearch, IconUp } from './Icons';

interface Props {
  entry: LogEntry;
  group: GroupInfo | null;
  kind: FileKind | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onContext: () => void;
  onSource: () => void;
  onSimilar: () => void;
  onCopy: () => void;
  onSearchValue: (v: string) => void;
  onExcludeValue: (v: string) => void;
  onExcludeSource: () => void;
  pinned: boolean;
  onPin: () => void;
  /** Note attachée à la ligne épinglée. */
  note: string;
  onNote: (text: string) => void;
  onFollow: (id: string) => void;
  /** Ne garder que les événements Windows de cet ID. */
  onEventId: (id: string) => void;
  /** Crée une règle de diagnostic personnelle à partir de cette ligne. */
  onCreateRule: () => void;
}

/** Trace de pile : les suites de lignes de bibliothèques sont repliées, le code de l'application reste visible. */
function StackTrace({ lines }: { lines: string[] }) {
  const { t } = usePrefs();
  const parts = useMemo(() => foldStack(lines), [lines]);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  const toggle = (i: number) => { const next = new Set(open); if (next.has(i)) next.delete(i); else next.add(i); setOpen(next); };
  return (
    <div className="codebox stack">
      {parts.map((p, i) => (p.kind === 'line'
        ? <div key={i}>{p.text}</div>
        : (
          <div key={i}>
            <button type="button" className="fold" aria-expanded={open.has(i)} onClick={() => toggle(i)}>
              {open.has(i) ? '▾' : '▸'} {t.detail.frames(p.lines.length)} · {open.has(i) ? t.detail.framesHide : t.detail.framesShow}
            </button>
            {open.has(i) && p.lines.map((l, k) => <div key={k} className="lib">{l}</div>)}
          </div>
        )))}
    </div>
  );
}

function KvRow({ k, v, kind = 'str', depth = 0, note, onSearch, onExclude, onFollow }: { k: string; v: string; kind?: string; depth?: number; /** Signification d'une valeur codée. */ note?: string; onSearch?: (v: string) => void; onExclude?: (v: string) => void; onFollow?: (v: string) => void }) {
  const { t } = usePrefs();
  return (
    <div className="kv">
      <span className="fk" style={{ paddingLeft: depth * 14 }} title={k}>{k}</span>
      {onSearch && kind !== 'obj'
        ? (
          <span className="fv-wrap">
            <button type="button" className={'fv tv-' + kind} onClick={() => onSearch(v)} title={t.detail.searchValue}>{v}{note && <span className="fv-note"> — {note}</span>}</button>
            {onFollow && isIdLike(k, v) && <button type="button" className="fv-x follow" onClick={() => onFollow(v)} aria-label={t.detail.follow + ' : ' + v} title={t.detail.follow}><IconRoute size={15} /></button>}
            {onExclude && <button type="button" className="fv-x" onClick={() => onExclude(v)} aria-label={t.detail.excludeValue + ' : ' + v} title={t.detail.excludeValue}><IconMinus size={15} /></button>}
          </span>
        )
        : <span className={kind === 'obj' ? 'tv-obj' : 'fv tv-' + kind} style={{ cursor: 'default' }}>{v}</span>}
    </div>
  );
}

export function DetailPanel({ entry: sel, group: g, kind, onClose, onPrev, onNext, onContext, onSource, onSimilar, onCopy, onSearchValue, onExcludeValue, onExcludeSource, pinned, onPin, note, onNote, onFollow, onEventId, onCreateRule }: Props) {
  const { prefs, t } = usePrefs();
  const L = prefs.lang;
  const isWinStructured = !!sel.win && !!sel.fields && 'System' in sel.fields;
  const fields = useMemo(() => {
    const fl: FlatField[] = [];
    if (sel.fields && typeof sel.fields === 'object' && !isWinStructured) flatten(sel.fields, null, 0, fl);
    return fl;
  }, [sel, isWinStructured]);
  const rules = useMemo(() => diagnose(sel), [sel]);
  const sql = useMemo(() => formatSql(sel.full || sel.msg), [sel]);
  const sys = (sel.win?.system ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  const chan = str(sys.Channel);

  // Mots-clés d'audit Windows : 0x8020… succès, 0x8010… échec
  const kw = str(sys.Keywords).toLowerCase();
  const audit = kw.startsWith('0x8020') ? t.detail.win.auditSuccess : kw.startsWith('0x8010') ? t.detail.win.auditFailure : '';

  const winMeta: [string, string][] = sel.win ? ([
    [t.detail.win.eventId, sel.win.id + (winEventLabel(sel.win.id, sel.win.provider, L) ? ' · ' + winEventLabel(sel.win.id, sel.win.provider, L) : '')],
    [t.detail.win.provider, sel.win.provider],
    [t.detail.win.channel, chan],
    [t.detail.win.computer, str(sys.Computer)],
    [t.detail.win.user, str(sys.UserID) + (winValueLabel('UserID', str(sys.UserID), L) ? ' — ' + winValueLabel('UserID', str(sys.UserID), L) : '')],
    [t.detail.win.process, sys.ProcessID ? str(sys.ProcessID) + (sys.ThreadID ? ' / ' + str(sys.ThreadID) : '') : ''],
    [t.detail.win.task, str(sys.Task) && str(sys.Task) !== '0' ? str(sys.Task) : ''],
    [t.detail.win.keywords, audit || (kw && kw !== '0x8000000000000000' ? str(sys.Keywords) : '')],
    [t.detail.win.record, str(sys.EventRecordID)],
  ] as [string, string][]).filter(([, v]) => v !== '') : [];
  const winData = sel.win ? Object.entries(sel.win.data).filter(([, v]) => v !== '') : [];

  return (
    <>
      <div className="side-head">
        <span className={'lv lv-' + sel.lv}>{LV_SHORT[sel.lv]}</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t.detail.record} {sel.n} · {kind ? t.kinds[kind] : t.formats[sel.format]}{chan ? ' · ' + chan : ''}
        </span>
        <button className="icon-btn" type="button" aria-pressed={pinned} aria-label={pinned ? t.detail.unpin : t.detail.pin} title={pinned ? t.detail.unpin : t.detail.pin} onClick={onPin} style={pinned ? { color: 'var(--accent)' } : undefined}><IconPin size={18} /></button>
        <button className="icon-btn" type="button" aria-label={t.detail.prev} title={t.detail.prev} onClick={onPrev}><IconUp size={18} /></button>
        <button className="icon-btn" type="button" aria-label={t.detail.next} title={t.detail.next} onClick={onNext}><IconDown size={18} /></button>
        <button className="icon-btn" type="button" aria-label={t.detail.close} title={t.detail.close} onClick={onClose}><IconClose size={18} /></button>
      </div>

      <div className="side-body">
        <pre className="msgbox">{sel.full || displayMsg(sel, L) || t.detail.empty}</pre>

        <div className="meta">
          <div><span className="lbl">{t.detail.timestamp}</span><span className="v">{sel.time !== null ? fmtFull(sel.time, sel.timeOnly) : t.viewer.noTime}</span></div>
          <div><span className="lbl">{t.detail.level}</span><span className="v">{t.levels[sel.lv]}{sel.levelGuess ? t.detail.guessed : ''}</span></div>
          {sel.file && <div><span className="lbl">{t.detail.file}</span><span className="v mono" style={{ fontSize: 13.5 }}>{sel.file}</span></div>}
          <div><span className="lbl">{t.detail.source}</span><span className="v mono" style={{ fontSize: 13.5 }}>{sel.source || '—'}</span></div>
        </div>

        <div className="actions">
          <button className="btn btn-sm" type="button" onClick={onContext}><IconContext size={15} />{t.detail.showContext}</button>
          {sel.win && sel.win.id && <button className="btn btn-sm" type="button" onClick={() => onEventId(sel.win!.id)} title={t.viewer.filterEventId}><IconFilter size={15} />ID {sel.win.id}</button>}
          {sel.source && <button className="btn btn-sm" type="button" onClick={onSource}><IconFilter size={15} />{t.detail.thisSource}</button>}
          {sel.source && <button className="btn btn-sm" type="button" onClick={onExcludeSource}><IconMinus size={15} />{t.detail.excludeSource}</button>}
          <button className="btn btn-sm" type="button" onClick={onSimilar}><IconSearch size={15} />{t.detail.similar}</button>
          <button className="btn btn-sm" type="button" onClick={onCopy}><IconCopy size={15} />{t.detail.copy}</button>
        </div>

        {pinned && (
          <label className="section note">
            <span className="lbl">{t.detail.note}</span>
            <textarea className="field" rows={2} value={note} onChange={(e) => onNote(e.target.value)} placeholder={t.detail.notePlaceholder} maxLength={2000} />
          </label>
        )}

        {g && g.count > 1 && (
          <div className="groupnote">
            {t.detail.occurrences(fmtNum(g.count), g.first !== null ? fmtFull(g.first, sel.timeOnly) : null, g.last !== null ? fmtFull(g.last, sel.timeOnly) : null)}
          </div>
        )}

        <EntryDiagnosis entry={sel} rules={rules} onCreateRule={onCreateRule} />

        {sql && (
          <div className="section">
            <span className="lbl">{t.detail.sql}</span>
            <pre className="codebox">{sql}</pre>
          </div>
        )}

        {winMeta.length > 0 && (
          <div className="section">
            <span className="lbl">{t.detail.win.title}</span>
            <div>{winMeta.map(([k, v]) => <KvRow key={k} k={k} v={v} />)}</div>
          </div>
        )}

        {winData.length > 0 && (
          <div className="section">
            <div className="section-head"><span className="lbl">{t.detail.win.data}</span><span style={{ fontSize: 12, color: 'var(--text-3)' }}>{t.detail.fieldsHint}</span></div>
            <div>{winData.map(([k, v]) => <KvRow key={k} k={k} v={v} note={winValueLabel(k, v, L, sel.win?.id)} onSearch={onSearchValue} onExclude={onExcludeValue} onFollow={onFollow} />)}</div>
          </div>
        )}

        {sel.extra.length > 0 && (
          <div className="section">
            <span className="lbl">{t.detail.stack}</span>
            <StackTrace key={sel.id} lines={sel.extra} />
          </div>
        )}

        {fields.length > 0 && (
          <div className="section">
            <div className="section-head"><span className="lbl">{t.detail.fields}</span><span style={{ fontSize: 12, color: 'var(--text-3)' }}>{t.detail.fieldsHint}</span></div>
            <div>{fields.map((f, i) => <KvRow key={i} k={f.k} v={f.v} kind={f.kind} depth={f.depth} onSearch={onSearchValue} onExclude={onExcludeValue} onFollow={onFollow} />)}</div>
          </div>
        )}

        <details>
          <summary className="lbl">{t.detail.raw}</summary>
          <pre className="codebox" style={{ marginTop: 8, color: 'var(--text-2)' }}>{prettyRaw(sel.raw)}</pre>
        </details>
      </div>
    </>
  );
}
