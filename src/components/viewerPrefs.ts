// Préférences mémorisées propres au lecteur (regroupement, ordre, tailles des panneaux…).

const PREF_KEY = 'logfern.prefs';

export interface ViewerPrefs {
  group?: boolean;
  newest?: boolean;
  wrap?: boolean;
  /** Largeur (panneau à droite) et hauteur (panneau dessous) du panneau latéral. */
  side?: number;
  sideH?: number;
  /** Largeur de la colonne Source. */
  srcW?: number;
  /** Frise affichée ou repliée. */
  hist?: boolean;
  /** Dernier onglet ouvert dans le panneau Statistiques. */
  statsTab?: string;
}

export function loadViewerPrefs(): ViewerPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch { return {}; }
}

export function saveViewerPref<K extends keyof ViewerPrefs>(k: K, v: ViewerPrefs[K]): void {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...loadViewerPrefs(), [k]: v })); } catch { /* stockage indisponible */ }
}
