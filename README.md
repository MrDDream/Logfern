# logfern

Lecteur de logs **100 % local** : on dépose un fichier, logfern reconnaît le format, colore les niveaux,
regroupe les répétitions et permet de filtrer par texte, niveau, source ou période. Aucun octet ne quitte
le navigateur (pas de serveur, pas d'envoi réseau).

**Utiliser en ligne : https://mrddream.github.io/Logfern/**

Design de référence : canvas Claude Design « logfern — lecteur de logs ».

## Formats reconnus

| Famille | Détails |
| --- | --- |
| Texte | `date niveau [thread] logger - message`, traces de pile Java/Python rattachées à l'entrée |
| JSON lines | pino/bunyan (niveaux numériques), Caddy (accès), enveloppe Docker `json-file` |
| logfmt | `time=… level=… msg=…` |
| Syslog | RFC 3164, RFC 5424, `journalctl -o short-iso` |
| Accès web | Nginx / Apache *combined*, IIS (W3C `#Fields:`) |
| Windows | `.evtx` natif (décodeur BinXML), exports CSV / TXT / XML de l'Observateur d'événements, `Get-WinEvent \| ConvertTo-Json` |
| Compression | `.gz` (via `DecompressionStream`) |

Limite : 250 000 entrées par fichier.

## Fonctionnalités

- Recherche texte ou regex avec surlignage, filtre de source (avec suggestions), puces de niveaux
- Histogramme empilé erreurs / alertes / autres : clic ou glisser pour choisir une période
- Regroupement des messages qui ne diffèrent que par des nombres, UUID ou hex
- Contexte : lignes voisines d'une entrée, filtres ignorés
- Panneau de détail : champs structurés cliquables, trace de pile, entrée brute
- Copier / exporter les lignes filtrées
- Clavier : `↑` `↓` (ou `j` `k`) naviguer, `/` rechercher, `c` contexte, `Échap` fermer
- Préférences d'affichage (regrouper, récents en haut, retour à la ligne) mémorisées en `localStorage`

## Développement

```bash
npm install
npm run dev        # serveur de développement Vite
npm test           # tests Vitest (parseurs + rendu jsdom)
npm run build      # vérification de types + build statique dans dist/
```

Le build produit un site statique (`dist/`) déployable sur n'importe quel hébergement de fichiers.
Chaque push sur `main` lance les tests puis publie le site sur GitHub Pages
(`.github/workflows/deploy.yml`).

## Structure

```
src/
  lib/
    types.ts      types et constantes (niveaux, formats)
    parse.ts      parseurs texte, JSON, logfmt, syslog, accès, IIS
    windows.ts    .evtx (BinXML) et exports Windows
    load.ts       lecture fichier / texte → données affichables
    view.ts       filtres, regroupement, histogramme
    samples.ts    exemples générés (graine fixe)
  components/     Viewer, DetailPanel, Histogram, EmptyState, Brand, Icons
docs/logos/       propositions de logo (SVG)
```
