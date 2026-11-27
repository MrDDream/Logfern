// Types partagés par les parseurs, la vue filtrée et l'interface.

export type Level = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
export type LevelKey = Level | 'none';
export type Format = 'json' | 'logfmt' | 'access' | 'syslog' | 'text' | 'windows';
export type Fields = Record<string, unknown>;

/** Résultat brut d'un parseur pour une ligne / un événement. */
export interface ParsedLine {
  format: Format;
  time: number | null;
  timeOnly?: boolean;
  level: Level | null;
  /** Vrai quand le niveau est déduit du contenu (statut HTTP, mots-clés…). */
  levelGuess: boolean;
  msg: string;
  /** Message complet (événements Windows rendus), sinon `msg`. */
  full?: string | null;
  source: string | null;
  fields: Fields | null;
  raw?: string;
  /** Numéro de ligne (ou d'enregistrement) dans le fichier d'origine. */
  n?: number;
  /** Lignes de suite rattachées (traces de pile…). */
  extra?: string[];
}

/** Entrée normalisée affichée par logfern. */
export interface LogEntry extends ParsedLine {
  id: number;
  n: number;
  raw: string;
  extra: string[];
  lv: LevelKey;
  /** Clé de regroupement, calculée à la demande. */
  gk?: string;
}

export interface ParseResult {
  entries: LogEntry[];
  fmt: Partial<Record<Format, number>>;
  src: Record<string, number>;
  lv: Partial<Record<LevelKey, number>>;
  tMin: number;
  tMax: number;
  truncated: boolean;
}

export const LEVELS: LevelKey[] = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'none'];

export const LV_SHORT: Record<LevelKey, string> = {
  fatal: 'FTL', error: 'ERR', warn: 'WRN', info: 'INF', debug: 'DBG', trace: 'TRC', none: '···',
};

export const LV_LABEL: Record<LevelKey, string> = {
  fatal: 'Fatal', error: 'Erreur', warn: 'Alerte', info: 'Info', debug: 'Debug', trace: 'Trace', none: 'Sans niveau',
};

export const FMT_LABEL: Record<Format, string> = {
  json: 'JSON lines', logfmt: 'logfmt', access: 'Accès HTTP', syslog: 'Syslog', text: 'Texte', windows: 'Windows',
};

/** Nombre maximal d'entrées chargées par fichier. */
export const MAX_LINES = 250000;
/** Nombre de lignes rendues par page dans la liste. */
export const PAGE = 400;
