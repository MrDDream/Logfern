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

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/viewer-dark.png">
    <img src="docs/screenshots/viewer-light.png" alt="Le lecteur logfern : filtres de niveau, frise temporelle, lignes de log et panneau de détail avec un diagnostic">
  </picture>
</p>

Déposez un fichier de log sur la page : logfern reconnaît le format, colore les niveaux, fusionne les
messages répétés, trace une frise temporelle sélectionnable et explique les erreurs qu’il connaît,
avec des vérifications concrètes. L’interface est en anglais par défaut ; choisissez le français avec
le drapeau en haut à droite.

## Points forts

- **Détection automatique du format** : texte avec niveaux, JSON lines, logfmt, syslog, journaux d’accès web, de conteneurs, de bases de données et journaux Windows, même mélangés dans un fichier.
- **Journaux Windows en natif** : ouvrez directement les `.evtx` (décodeur binaire intégré), ou les exports de l’Observateur d’événements (CSV, TXT, XML) et `Get-WinEvent | ConvertTo-Json`. Les événements courants ont un message lisible et traduit, et une vue structurée (ID, fournisseur, journal, ordinateur, utilisateur, données) ; les valeurs codées sont traduites (types d’ouverture de session, codes d’état, SID connus, privilèges, droits d’accès). Les **sessions utilisateur** relient chaque ouverture de session à sa fermeture.
- **Diagnostic** : plus de 60 règles intégrées pour Windows (services, ouvertures de session, Active Directory, SQL Server, Hyper-V, Bureau à distance, tâches planifiées, BitLocker, DNS, DHCP, impression), Linux, conteneurs et Kubernetes, serveurs web, applications et bases de données (services qui plantent, redémarrages inattendus, échecs de connexion, OOM killer, disque plein, force brute SSH, certificats TLS, erreurs 5xx, images introuvables, pools de connexions, interblocages…). Chacune explique ce que ça veut dire, liste quoi vérifier avec des commandes prêtes à l’emploi et propose des liens de recherche. La vue **Diagnostic** résume les problèmes du fichier, filtre leurs entrées en un clic et exporte un rapport Markdown. Vous pouvez ajouter **vos propres règles** (un texte ou un ID d’événement Windows, avec votre explication et vos vérifications) ; les rafales d’erreurs et les lignes épinglées sont repérées sur la frise.
- **Une recherche qui suit vos besoins** : tapez des mots (tous requis), des `"phrases exactes"`, des `-exclusions` et des filtres par champ comme `level:>=warn`, `source:nginx` ou `status:>=500` ; ou passez en expression régulière. Puces de niveau, filtre de source avec suggestions, période glissée sur l’histogramme, **filtre par jour et par heure** (un jour ou plusieurs, entre deux heures, avant ou après) et, pour les journaux Windows, **filtre par ID d’événement** complètent le tout.
- **Plusieurs fichiers à la fois** : ouvrez ou déposez plusieurs fichiers (ou un `.zip`) ; chacun a son onglet et ses propres filtres. **Tous les fichiers** les fusionne en une seule frise pour corréler, par exemple, une erreur d’application avec le journal système.
- **Incidents et nouveautés** : les rafales d’erreurs sont repérées et résumées (quand, combien, quels messages) ; choisissez une période pour lister les messages qui y apparaissent pour la première fois, et repérez les alertes et erreurs rares.
- **Suivre un identifiant** : cliquez un identifiant de requête, de session ou d’ouverture de session pour voir son fil à travers les lignes, et à travers les fichiers dans la vue fusionnée.
- **Graphiques et comparaisons** : tracez un champ numérique dans le temps (moyenne, 95e centile, maximum…), comparez une période à celle qui la précède, ou deux fichiers de la vue fusionnée.
- **Statistiques, en onglets** : sources, messages, IP, chemins, statuts HTTP ou ID d’événements les plus fréquents parmi les entrées filtrées (un clic filtre sur la valeur), le graphique, les comparaisons et, pour les journaux Windows, les sessions, la sécurité et les processus.
- **Enquête Windows** : un **résumé de sécurité** (échecs de connexion par compte, par origine et par motif, verrouillages, comptes et groupes modifiés, nouveaux services et tâches, journaux effacés), l’**arbre des processus** (événements 4688/4689 et Sysmon 1/5, avec lignes de commande et durées) et les **sessions Bureau à distance** (connexion, déconnexion, reconnexion, fermeture).
- **Voir l’essentiel** : regroupement des messages qui ne diffèrent que par des nombres ou identifiants, épingles avec notes (reprises dans le rapport), écart avec la ligne précédente, saut à une heure, lignes autour d’une entrée.
- **Confortable à lire** : thèmes sombre et clair, espacement, taille du texte et police réglables, heure locale ou UTC, détail à droite ou en dessous, colonnes redimensionnables, surlignages personnalisés, filtres enregistrés, JSON et SQL indentés, traces de pile avec les lignes de bibliothèques repliées. Utilisable sur téléphone, et validé par un contrôle d’accessibilité automatique dans les deux thèmes.
- **Export** : les entrées filtrées en texte, CSV (une colonne par champ) ou JSON ; le diagnostic en rapport Markdown ou en **page imprimable** (ou PDF) avec la frise ; et vos **réglages** (filtres enregistrés, surlignages, formats de ligne, règles, affichage) dans un fichier à emporter sur un autre poste.
- **Gros fichiers** : jusqu’à 250 000 entrées. L’analyse tourne en arrière-plan et la liste défile en continu : la page reste fluide.
- **Fonctionne hors ligne** : installable ; une fois chargée, l’application tourne sans connexion. Installée, elle apparaît dans « Ouvrir avec » pour les fichiers de log. Collez un journal avec Ctrl+V sur l’accueil, ou déposez un dossier entier. Sous Chrome et Edge, elle liste aussi les fichiers récents avec leurs derniers filtres (conservés sur votre appareil), ouvre un dossier entier et suit en direct un fichier qui grossit.
- **Confidentiel par conception** : pas de serveur, pas de compte, pas de pistage, polices embarquées. Une politique de sécurité (`connect-src 'none'`) fait refuser par le navigateur lui-même toute requête réseau de la page. Les liens de recherche ne s’ouvrent qu’au clic, et la requête est nettoyée des données personnelles (IP, e-mails, identifiants, chemins utilisateur).

## Formats reconnus

| Famille | Détails |
| --- | --- |
| Texte | `date niveau [thread] logger - message`, traces de pile Java/Python rattachées à l’entrée ; ou votre propre format, décrit une fois par une expression régulière |
| Tableaux | CSV et TSV avec ligne d’en-tête : chaque colonne devient un champ interrogeable |
| JSON lines | pino / bunyan (niveaux numériques), accès Caddy et Traefik, Docker `json-file`, `journalctl -o json`, AWS CloudTrail |
| logfmt | `time=… level=… msg=…` |
| Syslog | RFC 3164, RFC 5424, `journalctl -o short-iso`, HAProxy |
| Web | accès Nginx / Apache *combined*, journal d’erreurs Apache, IIS (W3C `#Fields:`) |
| Conteneurs | journaux de conteneurs Kubernetes (CRI), klog (kubelet, serveur d’API) |
| Bases de données | journaux d’erreurs PostgreSQL, MySQL / MariaDB |
| Mobile | logcat Android (`threadtime`, `brief`) |
| Windows | `.evtx` natif, exports CSV / TXT / XML de l’Observateur d’événements, JSON PowerShell |
| Archives | `.gz` et `.zip` (décompressés dans le navigateur) |

## Syntaxe de recherche

| Exemple | Signification |
| --- | --- |
| `error timeout` | entrées contenant les deux mots |
| `"connection refused"` | phrase exacte |
| `-healthcheck` | exclure un mot |
| `level:error` · `level:>=warn` | un niveau, ou ce niveau et au-dessus |
| `source:nginx` · `-source:cron` | filtrer ou exclure une source |
| `status:>=500` · `method:POST` | tout champ du fichier (`:` contient, `:=` égal, `>` `>=` `<` `<=` comparent) |
| `id:4625` · `-id:4624` | un ID d’événement Windows |
| `file:app.log` | un fichier, dans la vue fusionnée |

## Captures d’écran

| Accueil | Problèmes détectés |
| --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png"><img src="docs/screenshots/home-light.png" alt="Page d’accueil avec la zone de dépôt et les exemples"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/diagnosis-dark.png"><img src="docs/screenshots/diagnosis-light.png" alt="Panneau Diagnostic listant les problèmes trouvés dans le fichier"></picture> |

Régénérez-les avec `npm run screenshots` (chaque passage de la CI les produit aussi).

## Raccourcis clavier

| Touche | Action |
| --- | --- |
| `↑` `↓` ou `j` `k` | Passer d’une entrée à l’autre |
| `/` | Aller à la recherche |
| `c` | Afficher le contexte de l’entrée sélectionnée |
| `b` | Épingler ou désépingler l’entrée sélectionnée |
| `Échap` | Fermer les suggestions, le panneau, puis effacer la recherche |
| `?` | Aide, raccourcis et visite guidée |
| `←` `→` sur un onglet | Changer de fichier ; `Suppr` le ferme |

## Lancer en local

```bash
npm install
npm run dev        # serveur de développement
npm run lint       # oxlint
npm test           # tests unitaires et d’interface (Vitest + jsdom)
npm run build      # vérification de types + build statique dans dist/
npm run e2e        # tests navigateur sur le build (Playwright : fonctions, accessibilité, mobile)
```

Le build est un site statique : hébergez `dist/` où vous voulez. Chaque push sur `main` lance le lint,
les tests unitaires, le build et les tests navigateur, puis publie sur GitHub Pages
(`.github/workflows/deploy.yml`).

## Ajouter une règle de diagnostic

Les règles sont dans `src/lib/diagnose.ts`. Une règle a un `id`, une `platform`, une `severity`, un
`test` (fournisseur Windows + ID d’événements, ou expression régulière sur le message), un titre, une
explication et une liste d’étapes en anglais et en français, et une `query` pour les liens de
recherche. Ajoutez une ligne d’exemple à la table de
`src/lib/diagnose.test.ts` : chaque règle doit en avoir une.

## Technologies

React 19, TypeScript, Vite, Vitest, Playwright. Aucun backend, aucune dépendance d’exécution hormis React et les polices embarquées.

## Licence

[MIT](LICENSE). Le fichier de test `src/lib/fixtures/security.evtx` vient du projet
[evtx](https://github.com/omerbenamram/evtx) (Apache-2.0).
