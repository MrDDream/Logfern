# Logfern

Lecteur de logs 100 % local dans le navigateur (aucun envoi réseau). Vite + React 19 + TypeScript, tests Vitest.
Publié sur GitHub Pages à chaque push sur `main` : https://mrddream.github.io/Logfern/

- `src/lib/` : logique pure (parseurs, décodeur .evtx, diagnostic, filtres), testée dans `src/lib/parse.test.ts`
- `src/components/` : interface ; `src/App.test.tsx` teste les parcours sous jsdom
- `src/i18n/en.ts` et `fr.ts` : textes de l'interface (anglais par défaut) ; `fr.ts` doit garder la même forme que `en.ts`
- `src/prefs.tsx` : langue, thème (sombre par défaut) et réglages d'affichage, mémorisés en localStorage
- Couleurs : uniquement via les variables CSS de `src/styles.css` (thèmes sombre et clair)
- `npm test`, `npm run build` (inclut `tsc --noEmit`)
- README en anglais (`README.md`) et en français (`README.fr.md`) : les tenir à jour ensemble

## Règles

- Réponds et commente en français
- Ne commite jamais de secrets : ils vont dans .env
