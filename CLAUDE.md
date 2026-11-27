# Logfern

Lecteur de logs 100 % local dans le navigateur (aucun envoi réseau). Vite + React 19 + TypeScript, tests Vitest.

- `src/lib/` : logique pure (parseurs, filtres) — testée dans `src/lib/parse.test.ts`
- `src/components/` : interface, fidèle au canvas Claude Design « logfern — lecteur de logs »
- `npm test`, `npm run build` (inclut `tsc --noEmit`)

## Règles

- Réponds et commente en français
- Ne commite jamais de secrets : ils vont dans .env
