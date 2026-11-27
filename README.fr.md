<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/logo-dark.svg">
    <img src="docs/logo/logo-light.svg" alt="" width="96" height="96">
  </picture>
</p>

<h1 align="center">logfern</h1>

<p align="center">
  <b>Vos logs, enfin lisibles.</b><br>
  Un lecteur de logs rapide qui tourne entièrement dans votre navigateur : rien n’est jamais envoyé.
</p>

<p align="center">
  <a href="https://mrddream.github.io/Logfern/"><b>Ouvrir logfern →</b></a>
  &nbsp;·&nbsp;
  <a href="README.md">Read in English</a>
</p>

---

Déposez un fichier de log sur la page : logfern reconnaît le format, colore les niveaux, fusionne les
messages répétés, trace une frise temporelle sélectionnable et explique les erreurs qu’il connaît,
avec des vérifications concrètes. L’interface est en anglais par défaut ; choisissez le français avec
le drapeau en haut à droite.

## Points forts

- **Détection automatique du format** : texte avec niveaux, JSON lines, logfmt, syslog, journaux d’accès web, IIS et journaux Windows, même mélangés dans un fichier.
- **Journaux Windows en natif** : ouvrez directement les `.evtx` (décodeur binaire intégré), ou les exports de l’Observateur d’événements (CSV, TXT, XML) et `Get-WinEvent | ConvertTo-Json`. Les événements courants ont un message lisible et traduit, et une vue structurée (ID, fournisseur, journal, ordinateur, utilisateur, données).
- **Diagnostic** : plus de 40 règles intégrées pour Windows, Linux, serveurs web, applications et bases de données (services qui plantent, redémarrages inattendus, échecs de connexion, OOM killer, disque plein, force brute SSH, certificats TLS, erreurs 5xx, pools de connexions, interblocages…). Chacune explique ce que ça veut dire, liste quoi vérifier avec des commandes prêtes à l’emploi et propose des liens de recherche. La vue **Diagnostic** résume les problèmes du fichier et filtre leurs entrées en un clic.
- **Filtrer en un geste** : recherche texte ou regex avec surlignage, puces de niveau (un clic isole un niveau, les suivants en ajoutent), filtre de source avec suggestions, période glissée sur l’histogramme.
- **Voir l’essentiel** : regroupement des messages qui ne diffèrent que par des nombres, identifiants ou valeurs hexadécimales, avec leur nombre et leur période.
- **Remonter le fil** : affichage des lignes autour d’une entrée, filtres ignorés, lignes non correspondantes grisées.
- **Confortable à lire** : thèmes sombre et clair, espacement, taille du texte et police réglables, numéros de ligne optionnels, panneau de détail redimensionnable, navigation au clavier.
- **Plusieurs fichiers à la fois** : ouvrez ou déposez plusieurs fichiers ; chacun a son onglet, avec ses propres filtres et sa sélection.
- **Gros fichiers** : jusqu’à 250 000 entrées, avec une barre de progression pendant la lecture et l’analyse.
- **Confidentiel par conception** : pas de serveur, pas de compte, pas de pistage, polices embarquées. Les liens de recherche ne s’ouvrent qu’au clic, et la requête est nettoyée des données personnelles (IP, e-mails, identifiants, chemins utilisateur).

## Formats reconnus

| Famille | Détails |
| --- | --- |
| Texte | `date niveau [thread] logger - message`, traces de pile Java/Python rattachées à l’entrée |
| JSON lines | pino / bunyan (niveaux numériques), accès Caddy, enveloppe Docker `json-file` |
| logfmt | `time=… level=… msg=…` |
| Syslog | RFC 3164, RFC 5424, `journalctl -o short-iso` |
| Accès web | Nginx / Apache *combined*, IIS (W3C `#Fields:`) |
| Windows | `.evtx` natif, exports CSV / TXT / XML de l’Observateur d’événements, JSON PowerShell |
| Compression | `.gz` (décompressé dans le navigateur) |

## Raccourcis clavier

| Touche | Action |
| --- | --- |
| `↑` `↓` ou `j` `k` | Passer d’une entrée à l’autre |
| `/` | Aller à la recherche |
| `c` | Afficher le contexte de l’entrée sélectionnée |
| `Échap` | Fermer le panneau / effacer la recherche |

## Lancer en local

```bash
npm install
npm run dev        # serveur de développement
npm test           # tests unitaires et d’interface (Vitest + jsdom)
npm run build      # vérification de types + build statique dans dist/
```

Le build est un site statique : hébergez `dist/` où vous voulez. Chaque push sur `main` lance les tests
et publie sur GitHub Pages (`.github/workflows/deploy.yml`).

## Ajouter une règle de diagnostic

Les règles sont dans `src/lib/diagnose.ts`. Une règle a un `id`, une `platform`, une `severity`, un
`test` (fournisseur Windows + ID d’événements, ou expression régulière sur le message), un titre, une
explication et une liste d’étapes en anglais et en français, et une `query` pour les liens de
recherche. Ajoutez un cas de test dans `src/lib/parse.test.ts`.

## Technologies

React 19, TypeScript, Vite, Vitest. Aucun backend.
