// Zone de recherche : saisie avec suggestions (champs, valeurs, recherches récentes), mode regex, aide de syntaxe.

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { usePrefs } from '../prefs';
import { fmtNum } from '../lib/format';
import type { collectKeys } from '../lib/query';
import { suggest, type Suggestion } from '../lib/suggest';
import type { LogEntry } from '../lib/types';
import { savedActions, useSaved } from '../saved';
import { IconClose, IconHelp, IconHistory, IconSearch } from './Icons';
import type { FilterState } from './useFilters';
import { usePopover } from './usePopover';

interface Props {
  f: FilterState;
  entries: LogEntry[];
  /** Champs présents dans le fichier, pour la syntaxe `champ:valeur`. */
  keys: ReturnType<typeof collectKeys>;
  merged: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function SearchBox({ f, entries, keys, merged, inputRef }: Props) {
  const { t } = usePrefs();
  const V = t.viewer;
  const uid = useId();
  const saved = useSaved();
  const help = usePopover<HTMLDivElement>();
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(-1);
  const pendingCaret = useRef<number | null>(null);
  const { queryInput, regex } = f;

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!open) return [];
    // Zone vide : recherches récentes ; sinon champs et valeurs (pas en mode regex)
    if (!queryInput.trim()) return saved.history.map((h) => ({ label: h, value: h, caret: h.length }));
    return regex ? [] : suggest(queryInput, caret, keys, entries, merged, fmtNum);
  }, [open, queryInput, caret, regex, keys, entries, merged, saved.history]);
  const showingHistory = open && !queryInput.trim() && suggestions.length > 0;
  const accept = (sg: Suggestion) => {
    f.type(sg.value);
    setCaret(sg.caret);
    pendingCaret.current = sg.caret;
    setIdx(-1);
    // « champ: » accepté : on enchaîne sur ses valeurs
    setOpen(sg.value.slice(0, sg.caret).endsWith(':'));
  };
  // Replace le curseur après l'insertion d'une suggestion
  useEffect(() => {
    if (pendingCaret.current === null || !inputRef.current) return;
    inputRef.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  });

  return (
    <div className="searchbox" style={{ flex: '1 1 300px', minWidth: 0 }}>
      <IconSearch size={18} />
      <label className="sr" htmlFor={uid + 'q'}>{V.searchLabel}</label>
      <input id={uid + 'q'} ref={inputRef} className="bare mono" type="text" autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={suggestions.length > 0} aria-controls={uid + 'sug'} aria-autocomplete="list"
        aria-activedescendant={idx >= 0 ? uid + 'sug' + idx : undefined}
        placeholder={regex ? V.regexPlaceholder : V.searchPlaceholder}
        value={queryInput}
        onChange={(e) => { f.type(e.target.value); setCaret(e.target.selectionStart ?? e.target.value.length); setOpen(true); setIdx(-1); }}
        onFocus={() => setOpen(true)}
        onClick={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onBlur={() => { setOpen(false); setIdx(-1); savedActions.remember(queryInput); }}
        onKeyDown={(e) => {
          const n = suggestions.length;
          if (e.key === 'ArrowDown' && n) { e.preventDefault(); setIdx((idx + 1) % n); }
          else if (e.key === 'ArrowUp' && n) { e.preventDefault(); setIdx((idx - 1 + n) % n); }
          else if ((e.key === 'Enter' || e.key === 'Tab') && n && idx >= 0) { e.preventDefault(); accept(suggestions[idx]); }
          else if (e.key === 'Enter') { savedActions.remember(queryInput); setOpen(false); }
          // Échap ferme d'abord la liste, sans effacer la recherche
          else if (e.key === 'Escape' && n) { e.stopPropagation(); setOpen(false); setIdx(-1); }
        }}
        style={{ flex: 1, minWidth: 0 }} />
      <ul id={uid + 'sug'} className="suggest" role="listbox" aria-label={showingHistory ? V.recent : V.suggestions} hidden={suggestions.length === 0}>
        {showingHistory && <li className="suggest-head" role="presentation">{V.recent}</li>}
        {suggestions.map((sg, i) => (
          // mousedown : garder le focus dans le champ pendant le clic
          <li key={sg.label + i} id={uid + 'sug' + i} role="option" aria-selected={i === idx} className={i === idx ? 'on' : ''}
            onMouseDown={(e) => { e.preventDefault(); accept(sg); }} onMouseEnter={() => setIdx(i)}>
            {showingHistory && <IconHistory size={14} />}
            <span className="mono">{sg.label}</span>
            {sg.hint && <span className="hint">{sg.hint}</span>}
          </li>
        ))}
        {showingHistory && (
          <li role="presentation" className="suggest-foot">
            <button type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => { e.preventDefault(); savedActions.clearHistory(); }}>{V.clearHistory}</button>
          </li>
        )}
      </ul>
      {queryInput && (
        <button className="mini" type="button" onClick={() => { f.clearQuery(); inputRef.current?.focus(); }} aria-label={V.clearSearch} title={V.clearSearch}>
          <IconClose size={14} width={2.4} />
        </button>
      )}
      <button className="mini" type="button" aria-pressed={regex} onClick={f.toggleRegex} aria-label={V.regex} title={V.regex}>.*</button>
      <div className="popover-wrap" ref={help.ref}>
        <button className="mini" type="button" aria-expanded={help.open} aria-haspopup="dialog" onClick={() => help.setOpen(!help.open)} aria-label={V.searchHelp} title={V.searchHelp}><IconHelp size={16} /></button>
        {help.open && (
          <div className="popover help" role="dialog" aria-label={V.searchHelp}>
            <span className="lbl">{V.searchHelp}</span>
            <dl>
              {V.help.map(([ex, text]) => (
                <div key={ex}>
                  <dt><button type="button" className="fv mono" onClick={() => { f.setSearch(ex, false); help.setOpen(false); inputRef.current?.focus(); }}>{ex}</button></dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
            <span className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>{V.helpRegex}</span>
          </div>
        )}
      </div>
    </div>
  );
}
