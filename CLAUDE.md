# Logfern

Lecteur de logs 100 % local dans le navigateur (aucun envoi réseau). Vite + React 19 + TypeScript 7.
Publié sur GitHub Pages à chaque push sur `main` : https://mrddream.github.io/Logfern/

- `src/lib/` : logique pure (parseurs, décodeur .evtx, diagnostic, recherche, filtres), sans DOM :
  elle tourne aussi dans le worker `loadWorker.ts` (seul l'export XML Windows a besoin de `DOMParser`
  et repasse côté page)
- `src/components/` : interface ; un `Viewer` est monté par onglet, donc pas d'`id` HTML fixe (utiliser `useId`)
  — `Viewer.tsx` assemble : l'état des filtres est dans `useFilters.ts`, la barre d'outils dans `Toolbar.tsx` et
  `SearchBox.tsx`, les filtres actifs dans `FilterBar.tsx`, la liste dans `LogList.tsx`, le clavier dans
  `useViewerKeys.ts` ; le panneau Statistiques (`Stats.tsx`, `StatsWindows.tsx`) est en onglets et calcule ses données
- `src/i18n/en.ts` et `fr.ts` : textes de l'interface (anglais par défaut) ; `fr.ts` doit garder la même forme que `en.ts`
- `src/prefs.tsx` : langue, thème (sombre par défaut) et réglages d'affichage, mémorisés en localStorage ;
  `public/boot.js` applique thème et langue avant le premier rendu
- Couleurs : uniquement via les variables CSS de `src/styles.css` (thèmes sombre et clair)
- Le build ajoute une CSP `connect-src 'none'` et un service worker (`vite.config.ts`) : aucun `fetch`,
  aucun script ou style externe dans le code de l'application
- Vérifications : `npm run lint` (oxlint — ESLint ne gère pas encore TypeScript 7), `npm test` (Vitest,
  parcours d'interface sous jsdom), `npm run build` (inclut `tsc --noEmit`), `npm run e2e` (Playwright sur le
  build : fonctions, accessibilité axe, mobile ; tourne dans la CI et bloque le déploiement en cas d'échec)
- L'en-tête (logo, onglets, langue, thème) est rendu une seule fois par `App` ; chaque `Viewer` y place ses boutons par un portail
- `src/saved.ts` (filtres enregistrés, surlignages, historique) et `src/lib/recent.ts` (fichiers récents, IndexedDB) ne stockent
  rien hors de l'appareil
- Graphiques : suivre le skill `dataviz` (une série, un seul axe, couleur `--series` validée sur les deux thèmes,
  infobulle au survol et au clavier, tableau des valeurs)
- Toute règle de diagnostic a un exemple dans `src/lib/diagnose.test.ts`
- Règles de diagnostic personnelles : `setCustomRules` (`src/lib/diagnose.ts`) est appelé par `src/saved.ts` côté page
  et par le worker, qui reçoit les règles avec chaque demande de chargement
- Nouvelle version : incrémenter `package.json` et ajouter ses nouveautés (EN et FR) en tête de `src/whatsnew.ts`
- Rapport imprimable (`PrintReport.tsx`) : rendu hors de `#root`, visible seulement sous `@media print`, toujours en thème clair
- README en anglais (`README.md`) et en français (`README.fr.md`) : les tenir à jour ensemble

## Règles

- Réponds et commente en français
- Ne commite jamais de secrets : ils vont dans .env
