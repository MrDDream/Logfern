// Icônes au trait (SVG inline, couleur héritée du texte), reprises de la maquette.

import type { ReactNode } from 'react';

interface IconProps { size?: number; stroke?: string; width?: number }

function icon(children: ReactNode, defaults: { width?: number; join?: boolean } = {}) {
  return function Icon({ size = 16, stroke = 'currentColor', width }: IconProps) {
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke}
        strokeWidth={width ?? defaults.width ?? 2} strokeLinecap="round" strokeLinejoin={defaults.join === false ? undefined : 'round'}>
        {children}
      </svg>
    );
  };
}

export const IconFolder = icon(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />);
export const IconClose = icon(<path d="M6 6l12 12M18 6 6 18" />, { join: false });
export const IconLock = icon(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>);
export const IconFile = icon(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>);
export const IconUpload = icon(<path d="M12 16V4M6 10l6-6 6 6M4 20h16" />);
export const IconDownload = icon(<path d="M12 4v12M6 10l6 6 6-6M4 20h16" />);
export const IconClipboard = icon(<><rect x="8" y="3" width="8" height="4" rx="1" /><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" /></>);
export const IconSearch = icon(<><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>, { join: false });
export const IconSearchEmpty = icon(<><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M8 11h6" /></>, { join: false });
export const IconGroup = icon(<><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M6 13h12M8 17h8" /></>);
export const IconLines = icon(<><path d="M4 6h16M4 12h16M4 18h16" /><path d="M9 9v6" /></>);
export const IconContext = icon(<path d="M4 6h16M4 12h16M4 18h16" />);
export const IconSource = icon(<path d="M4 7h16M4 12h10M4 17h6" />);
export const IconNewest = icon(<path d="M7 4v16M3 8l4-4 4 4M14 6h7M14 12h5M14 18h3" />);
export const IconWrap = icon(<path d="M3 6h18M3 12h15a3 3 0 0 1 0 6h-4M3 18h6M16 16l-2 2 2 2" />);
export const IconCopy = icon(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>);
export const IconClock = icon(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, { join: false });
export const IconFilter = icon(<path d="M4 5h16l-6 7v6l-4 2v-8z" />);
export const IconUp = icon(<path d="m6 15 6-6 6 6" />);
export const IconDown = icon(<path d="m6 9 6 6 6-6" />);
