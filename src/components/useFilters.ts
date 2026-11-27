// État des filtres d'un lecteur : recherche, niveaux, source, période, jours et heures, ID d'événement,
// épingles, suivi d'un identifiant, problème diagnostiqué. Tout changement de filtre revient à la première
// page et, sauf mention contraire, quitte la vue « contexte ».

import { useEffect, useMemo, useRef, useState } from 'react';
import type { LoadedData } from '../lib/load';
import type { ViewerState } from '../lib/recent';
import { parseClock, parseDay } from '../lib/format';
import { ALL_LEVELS, HIST_N } from '../lib/view';
import { LEVELS, PAGE, type LevelKey } from '../lib/types';
import type { SavedFilter } from '../saved';
import { NO_WHEN, type WhenInput } from './WhenFilter';

const NO_LEVELS: Record<LevelKey, boolean> = { fatal: false, error: false, warn: false, info: false, debug: false, trace: false, none: false };

export function useFilters(data: LoadedData, initial?: ViewerState, onState?: (s: ViewerState) => void) {
  const [queryInput, setQueryInput] = useState(initial?.query ?? '');
  const [query, setQuery] = useState(initial?.query ?? '');
  const [regex, setRegex] = useState(initial?.regex ?? false);
  const [levels, setLevels] = useState(() => ({ ...ALL_LEVELS(), ...initial?.levels }));
  const [source, setSourceRaw] = useState(initial?.source ?? '');
  const [range, setRange] = useState<{ t: [number, number]; idx: [number, number] } | null>(null);
  // Zoom de l'histogramme : la période zoomée sert aussi de filtre
  const [zoom, setZoom] = useState<[number, number] | null>(initial?.period ?? null);
  const hMin = zoom ? zoom[0] : data.tMin;
  const hMax = zoom ? zoom[1] : data.tMax;
  /** Période filtrée : sélection sur l'histogramme, sinon période zoomée. */
  const period = range ? range.t : zoom;
  // Lignes épinglées, chacune avec une note facultative
  const [notes, setNotes] = useState<ReadonlyMap<number, string>>(() => new Map(initial?.pins));
  const pins = useMemo<ReadonlySet<number>>(() => new Set(notes.keys()), [notes]);
  const [onlyPins, setOnlyPinsRaw] = useState(false);
  // Identifiant suivi de ligne en ligne (requête, session, LogonId…)
  const [follow, setFollowRaw] = useState<string | null>(null);
  // Filtre par ID d'événement (journaux Windows)
  const [eventIds, setEventIdsRaw] = useState<ReadonlySet<string>>(() => new Set(initial?.eventIds));
  // Filtre par jours et par heures du jour (valeurs telles que saisies)
  const [whenInput, setWhenInputRaw] = useState<WhenInput>(initial?.when ?? NO_WHEN);
  const when = useMemo(() => {
    const w = { dayFrom: parseDay(whenInput.dayFrom), dayTo: parseDay(whenInput.dayTo), timeFrom: parseClock(whenInput.timeFrom), timeTo: parseClock(whenInput.timeTo) };
    return w.dayFrom === null && w.dayTo === null && w.timeFrom === null && w.timeTo === null ? null : w;
  }, [whenInput]);
  const [issueId, setIssueIdRaw] = useState<string | null>(null);
  // Pagination (hors défilement virtuel) et vue « contexte » autour d'une ligne
  const [limit, setLimit] = useState(PAGE);
  const [contextId, setContextId] = useState<number | null>(null);

  const touch = (keepContext = false) => { setLimit(PAGE); if (!keepContext) setContextId(null); };

  // Mémorise les filtres avec le fichier (réouverture depuis « Fichiers récents »)
  const onStateRef = useRef(onState);
  onStateRef.current = onState;
  useEffect(() => {
    if (!onStateRef.current) return;
    const id = setTimeout(() => onStateRef.current?.({ query, regex, source, levels, when: whenInput, eventIds: [...eventIds], period: range ? range.t : zoom, pins: [...notes.entries()] }), 600);
    return () => clearTimeout(id);
  }, [query, regex, source, levels, whenInput, eventIds, range, zoom, notes]);

  // Recherche différée pendant la frappe
  useEffect(() => {
    if (queryInput === query) return;
    const id = setTimeout(() => { setQuery(queryInput); touch(); }, 160);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryInput]);

  const setSearch = (value: string, isRegex: boolean) => { setQueryInput(value); setQuery(value); setRegex(isRegex); touch(); };
  const clearQuery = () => { setQueryInput(''); setQuery(''); touch(true); };
  /** Ajoute un terme à la recherche en cours (en repassant en mode texte si besoin). */
  const addTerm = (term: string) => {
    const base = regex ? '' : queryInput.trim();
    setSearch((base ? base + ' ' : '') + term, false);
  };
  const changeLevels = (lv: Record<LevelKey, boolean>) => { setLevels(lv); touch(); };
  const allLevels = LEVELS.every((l) => levels[l]);
  // Puces de niveau : tout est visible au départ ; un clic n'affiche que ce niveau,
  // les clics suivants en ajoutent ou en retirent ; plus aucun niveau = tout réafficher.
  const clickLevel = (l: LevelKey) => {
    if (allLevels) return changeLevels({ ...NO_LEVELS, [l]: true });
    const next = { ...levels, [l]: !levels[l] };
    changeLevels(LEVELS.some((k) => next[k] && (data.lvTotals[k] || 0) > 0) ? next : ALL_LEVELS());
  };

  return {
    queryInput, query, regex, levels, allLevels, source, range, zoom, period, hMin, hMax, notes, pins, onlyPins, follow, eventIds, whenInput, when, issueId, limit, contextId,
    setLimit, setContextId,
    /** Saisie dans la zone de recherche (appliquée après un court délai). */
    type: setQueryInput,
    setSearch, clearQuery, addTerm, changeLevels, clickLevel,
    toggleRegex: () => { setRegex(!regex); touch(true); },
    setSource: (v: string, keepContext = false) => { setSourceRaw(v); touch(keepContext); },
    setEventIds: (ids: ReadonlySet<string>, keepContext = false) => { setEventIdsRaw(ids); touch(keepContext); },
    setWhenInput: (w: WhenInput, keepContext = false) => { setWhenInputRaw(w); touch(keepContext); },
    setOnlyPins: (v: boolean) => { setOnlyPinsRaw(v); touch(); },
    setFollow: (id: string | null, keepContext = false) => { setFollowRaw(id); touch(keepContext); },
    /** Ne garder que les lignes d'un problème diagnostiqué (tous niveaux réaffichés). */
    showIssue: (id: string) => { setIssueIdRaw(id); setLevels(ALL_LEVELS()); touch(); },
    clearIssue: () => { setIssueIdRaw(null); touch(true); },
    /**
     * Sélection de tranches sur l'histogramme ; recliquer la même sélection l'annule.
     * Renvoie vrai si une nouvelle période vient d'être choisie.
     */
    selectRange: (a: number, b: number): boolean => {
      if (!(hMax > hMin)) return false;
      if (range && range.idx[0] === a && range.idx[1] === b) { setRange(null); touch(true); return false; }
      const w = (hMax - hMin) / HIST_N;
      setRange({ t: [hMin + a * w, b === HIST_N - 1 ? hMax + 1 : hMin + (b + 1) * w], idx: [a, b] });
      touch();
      return true;
    },
    /** Zoome sur la période sélectionnée. */
    zoomIn: () => { if (range) { setZoom(range.t); setRange(null); touch(true); } },
    /** Zoome sur une période donnée (incident, repère de la frise). */
    zoomTo: (p: [number, number]) => { setZoom(p); setRange(null); touch(); },
    clearPeriod: () => { setRange(null); setZoom(null); touch(true); },
    reset: () => {
      setQueryInput(''); setQuery(''); setSourceRaw(''); setRange(null); setZoom(null); setLevels(ALL_LEVELS()); setIssueIdRaw(null);
      setOnlyPinsRaw(false); setFollowRaw(null); setWhenInputRaw(NO_WHEN); setEventIdsRaw(new Set()); touch();
    },
    /** Applique un filtre enregistré. */
    apply: (s: SavedFilter) => {
      setSearch(s.query, s.regex); setSourceRaw(s.source); setLevels({ ...ALL_LEVELS(), ...s.levels });
      setWhenInputRaw(s.when ?? NO_WHEN); setEventIdsRaw(new Set(s.eventIds));
    },
    /** Épingle ou désépingle une ligne ; renvoie vrai si elle est maintenant épinglée. */
    togglePin: (id: number): boolean => {
      const next = new Map(notes);
      if (next.has(id)) next.delete(id); else next.set(id, '');
      setNotes(next);
      if (!next.size) setOnlyPinsRaw(false);
      return next.has(id);
    },
    setNote: (id: number, text: string) => { const next = new Map(notes); next.set(id, text); setNotes(next); },
  };
}

export type FilterState = ReturnType<typeof useFilters>;
