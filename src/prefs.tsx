// Préférences d'interface mémorisées : langue, thème et réglages d'affichage des logs.
// Par défaut : anglais et mode sombre.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setFormatLang, setFormatTz, type Lang } from './lib/format';
import { en, type Dict } from './i18n/en';
import { fr } from './i18n/fr';

/** `auto` suit le thème du système. */
export type Theme = 'dark' | 'light' | 'auto';
export type Density = 'compact' | 'comfortable' | 'spacious';
export type TextSize = 's' | 'm' | 'l' | 'xl';
export type LogFont = 'jetbrains' | 'system' | 'inter';

export interface UiPrefs {
  lang: Lang;
  theme: Theme;
  density: Density;
  textSize: TextSize;
  font: LogFont;
  lineNumbers: boolean;
  /** Fuseau d'affichage des heures. */
  tz: 'local' | 'utc';
  /** Colonne « écart avec la ligne précédente ». */
  delta: boolean;
  /** Emplacement du panneau de détail : à droite de la liste ou dessous. */
  detailPos: 'right' | 'bottom';
}

export const DEFAULT_DISPLAY: Pick<UiPrefs, 'density' | 'textSize' | 'font' | 'lineNumbers' | 'tz' | 'delta' | 'detailPos'> = {
  density: 'comfortable', textSize: 'm', font: 'jetbrains', lineNumbers: true, tz: 'local', delta: false, detailPos: 'right',
};
const DEFAULTS: UiPrefs = { lang: 'en', theme: 'dark', ...DEFAULT_DISPLAY };
const KEY = 'logfern.ui';

function load(): UiPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...(p && typeof p === 'object' ? p : {}) };
  } catch { return DEFAULTS; }
}

/** Valeurs admises de chaque réglage. */
const ALLOWED: { [K in keyof UiPrefs]: readonly UiPrefs[K][] } = {
  lang: ['en', 'fr'], theme: ['dark', 'light', 'auto'], density: ['compact', 'comfortable', 'spacious'], textSize: ['s', 'm', 'l', 'xl'],
  font: ['jetbrains', 'system', 'inter'], lineNumbers: [true, false], tz: ['local', 'utc'], delta: [true, false], detailPos: ['right', 'bottom'],
};

/** Ne garde d'un objet que les réglages connus dont la valeur est admise (import d'un fichier de réglages). */
export function cleanPrefs(x: unknown): Partial<UiPrefs> {
  const out: Record<string, unknown> = {};
  if (x && typeof x === 'object') {
    for (const k of Object.keys(ALLOWED) as (keyof UiPrefs)[]) {
      const v = (x as Record<string, unknown>)[k];
      if ((ALLOWED[k] as readonly unknown[]).includes(v)) out[k] = v;
    }
  }
  return out as Partial<UiPrefs>;
}

const DICTS: Record<Lang, Dict> = { en, fr };

// Variables CSS appliquées à la racine selon les réglages d'affichage
const SIZE: Record<TextSize, number> = { s: 12, m: 13.5, l: 15, xl: 16.5 };
const PAD: Record<Density, number> = { compact: 2, comfortable: 6, spacious: 11 };
const FONT: Record<LogFont, string> = {
  jetbrains: "'JetBrains Mono Variable','JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace",
  system: "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace",
  inter: "'Inter Variable',Inter,system-ui,sans-serif",
};

interface Ctx { prefs: UiPrefs; set: (patch: Partial<UiPrefs>) => void; t: Dict; /** Thème réellement affiché. */ dark: boolean }
const PrefsContext = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UiPrefs>(load);
  // Thème du système, suivi en direct pour le réglage « auto »
  const [systemLight, setSystemLight] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-color-scheme: light)');
    const on = () => setSystemLight(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const dark = prefs.theme === 'auto' ? !systemLight : prefs.theme === 'dark';
  // Les fonctions de formatage lisent la langue de façon synchrone
  setFormatLang(prefs.lang);
  setFormatTz(prefs.tz);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* stockage indisponible */ }
    const root = document.documentElement;
    root.lang = prefs.lang;
    document.title = DICTS[prefs.lang].docTitle;
    root.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0D1012' : '#F4F6F5');
    const size = SIZE[prefs.textSize];
    root.style.setProperty('--log-size', size + 'px');
    root.style.setProperty('--log-line', Math.round(size * 1.55) + 'px');
    root.style.setProperty('--row-pad', PAD[prefs.density] + 'px');
    root.style.setProperty('--log-font', FONT[prefs.font]);
  }, [prefs, dark]);

  const value = useMemo<Ctx>(() => ({
    prefs,
    dark,
    set: (patch) => setPrefs((p) => ({ ...p, ...patch })),
    t: DICTS[prefs.lang],
  }), [prefs, dark]);

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Ctx {
  const c = useContext(PrefsContext);
  if (!c) throw new Error('usePrefs doit être utilisé dans <PrefsProvider>');
  return c;
}
