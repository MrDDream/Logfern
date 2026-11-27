// Sélecteur de langue (drapeaux) et bascule clair / sombre, en haut à droite.

import { useId } from 'react';
import { usePrefs } from '../prefs';
import type { Lang } from '../lib/format';
import { IconMoon, IconSun } from './Icons';

function FlagGB() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="flag" viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <clipPath id={id + 's'}><path d="M0,0 v30 h60 v-30 z" /></clipPath>
      <clipPath id={id + 't'}><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
      <g clipPath={`url(#${id}s)`}>
        <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" clipPath={`url(#${id}t)`} stroke="#C8102E" strokeWidth="4" />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}

function FlagFR() {
  return (
    <svg className="flag" viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
      <rect width="1" height="2" fill="#002654" />
      <rect x="1" width="1" height="2" fill="#FFFFFF" />
      <rect x="2" width="1" height="2" fill="#CE1126" />
    </svg>
  );
}

const LANGS: { code: Lang; label: string; name: string; Flag: () => React.JSX.Element }[] = [
  { code: 'en', label: 'EN', name: 'English', Flag: FlagGB },
  { code: 'fr', label: 'FR', name: 'Français', Flag: FlagFR },
];

export function TopControls() {
  const { prefs, set, t } = usePrefs();
  const dark = prefs.theme === 'dark';
  return (
    <>
      <div className="langs" role="group" aria-label={t.language}>
        {LANGS.map(({ code, label, name, Flag }) => (
          <button key={code} type="button" className="lang" lang={code} aria-pressed={prefs.lang === code} title={name} onClick={() => set({ lang: code })}>
            {/* Le nom lu commence par le texte visible (« EN »), suivi du nom complet de la langue */}
            <Flag /><span>{label}</span><span className="sr"> – {name}</span>
          </button>
        ))}
      </div>
      <button type="button" className="icon-btn" onClick={() => set({ theme: dark ? 'light' : 'dark' })} aria-label={dark ? t.themeToLight : t.themeToDark} title={dark ? t.themeToLight : t.themeToDark}>
        {dark ? <IconSun size={19} /> : <IconMoon size={19} />}
      </button>
    </>
  );
}
