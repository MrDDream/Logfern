// Nouveautés par version, annoncées une fois après une mise à jour (et consultables depuis l'aide).

export interface Release { version: string; items: { en: string; fr: string }[] }

/** Les plus récentes d'abord. */
export const RELEASES: Release[] = [
  {
    version: '0.2.0',
    items: [
      { en: 'Statistics now come in tabs: overview, chart, comparison and, for Windows logs, sessions, security and processes.', fr: 'Les statistiques sont rangées en onglets : vue d’ensemble, graphique, comparaison et, pour les journaux Windows, sessions, sécurité et processus.' },
      { en: 'Windows: a security summary (failed logons by account and origin, lockouts, new services, cleared logs), the process tree and Remote Desktop sessions.', fr: 'Windows : un résumé de sécurité (échecs de connexion par compte et par origine, verrouillages, nouveaux services, journaux effacés), l’arbre des processus et les sessions Bureau à distance.' },
      { en: 'More System and Application events are written in plain words (shutdowns, updates, installations, .NET crashes).', fr: 'Davantage d’événements Système et Application sont rédigés en clair (arrêts, mises à jour, installations, plantages .NET).' },
      { en: 'Your own diagnosis rules: a text or an event ID, with your explanation and checks.', fr: 'Vos propres règles de diagnostic : un texte ou un ID d’événement, avec votre explication et vos vérifications.' },
      { en: 'Error bursts and pinned lines are marked on the timeline.', fr: 'Les rafales d’erreurs et les lignes épinglées sont repérées sur la frise.' },
      { en: 'A printable report (or PDF), and settings you can export to another computer.', fr: 'Un rapport imprimable (ou PDF), et des réglages exportables vers un autre poste.' },
      { en: 'Paste a log with Ctrl+V on the home page, or drop a whole folder.', fr: 'Collez un journal avec Ctrl+V sur l’accueil, ou déposez un dossier entier.' },
      { en: 'The CSV export has one column per field; live follow moved to the display menu.', fr: 'L’export CSV a une colonne par champ ; le suivi en direct est passé dans le menu Affichage.' },
    ],
  },
  {
    version: '0.1.0',
    items: [
      { en: 'Windows user sessions, chart of a field, live follow, built-in help and custom line format.', fr: 'Sessions utilisateur Windows, graphique d’un champ, suivi en direct, aide intégrée et format de ligne personnalisé.' },
    ],
  },
];

const KEY = 'logfern.seen';
/** Version de l'application chargée, sans le numéro de commit. */
export const APP_VERSION = __APP_VERSION__.split(' ')[0].replace(/^v/, '');

export function cmpVersion(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

/** Versions parues après celle donnée. */
export const releasesSince = (seen: string): Release[] => RELEASES.filter((r) => cmpVersion(r.version, seen) > 0 && cmpVersion(r.version, APP_VERSION) <= 0);

/**
 * Nouveautés à annoncer à l'ouverture. Jamais à la première visite ; un navigateur qui utilisait logfern
 * avant que la version vue soit mémorisée est considéré comme resté à la 0.1.0.
 */
export function pendingNews(): Release[] {
  try {
    const seen = localStorage.getItem(KEY);
    if (seen === null) {
      const known = Object.keys(localStorage).some((k) => k.startsWith('logfern.'));
      if (!known) { localStorage.setItem(KEY, APP_VERSION); return []; }
      return releasesSince('0.1.0');
    }
    return releasesSince(seen);
  } catch { return []; }
}

export function markNewsSeen(): void {
  try { localStorage.setItem(KEY, APP_VERSION); } catch { /* stockage indisponible */ }
}
