// Diagnostic hors ligne : une base de règles reconnaît les erreurs courantes (Windows, Linux,
// web, applications, bases de données) et propose une explication, des vérifications concrètes
// et des requêtes de recherche. Rien n'est envoyé : les liens de recherche ne s'ouvrent qu'au clic.

import type { Lang } from './format';
import type { LevelKey, LogEntry } from './types';

/** `custom` : règle définie par l'utilisateur. */
export type Platform = 'windows' | 'linux' | 'web' | 'app' | 'db' | 'network' | 'custom';
export type Severity = 'high' | 'medium' | 'low';

interface Txt { en: string; fr: string }
interface Steps { en: string[]; fr: string[] }

export interface Rule {
  id: string;
  platform: Platform;
  severity: Severity;
  title: Txt;
  why: Txt;
  steps: Steps;
  /** Requête de recherche web, construite à partir de l'entrée (sans données personnelles si possible). */
  query: (e: LogEntry) => string;
  test: (e: LogEntry, text: string) => boolean;
}

const WARN_UP: LevelKey[] = ['fatal', 'error', 'warn'];
const isWarnUp = (e: LogEntry) => WARN_UP.includes(e.lv);

/** Événement Windows d'un fournisseur et d'une liste d'ID. */
const win = (provider: RegExp, ids: string[]) => (e: LogEntry) => !!e.win && ids.includes(e.win.id) && provider.test(e.win.provider);
/** Motif texte, réservé aux alertes et erreurs pour éviter les faux positifs. */
const txt = (re: RegExp, any = false) => (e: LogEntry, t: string) => (any || isWarnUp(e)) && re.test(t);
const winQuery = (e: LogEntry) => 'Event ID ' + (e.win?.id ?? '') + ' ' + (e.win?.provider ?? '');

const RULES: Rule[] = [
  // ---------------- Windows ----------------
  {
    id: 'win-service-crash', platform: 'windows', severity: 'high',
    test: win(/service control manager/i, ['7031', '7034', '7023', '7024', '7032']),
    title: { en: 'A Windows service keeps crashing', fr: 'Un service Windows plante' },
    why: { en: 'The Service Control Manager saw the service process exit without being asked to stop. The real cause is usually logged by the application itself, just before this event.', fr: 'Le gestionnaire de services a vu le processus du service se terminer sans demande d’arrêt. La vraie cause est généralement journalisée par l’application elle-même, juste avant cet événement.' },
    steps: {
      en: ['Look in the Application log at the same time for a crash of the service process (events 1000, 1026 .NET Runtime, 1001).', 'Check the service binary and account: `sc qc "<service>"` and `Get-Service "<service>" | Format-List *`.', 'Review the recovery actions (services.msc → Properties → Recovery) so the service restarts cleanly.', 'Update or reinstall the software that provides the service; check the vendor’s known issues.', 'If it crashes at a regular interval, look for a scheduled task, a backup or an antivirus scan at that time.'],
      fr: ['Cherchez dans le journal Application, à la même heure, un plantage du processus du service (événements 1000, 1026 .NET Runtime, 1001).', 'Vérifiez le binaire et le compte du service : `sc qc "<service>"` et `Get-Service "<service>" | Format-List *`.', 'Contrôlez les actions de récupération (services.msc → Propriétés → Récupération) pour que le service redémarre proprement.', 'Mettez à jour ou réinstallez le logiciel qui fournit le service ; consultez les problèmes connus de l’éditeur.', 'S’il plante à intervalle régulier, cherchez une tâche planifiée, une sauvegarde ou une analyse antivirus à ce moment-là.'],
    },
    query: (e) => '"' + (e.win?.data.param1 || 'service') + '" service terminated unexpectedly event ' + (e.win?.id ?? ''),
  },
  {
    id: 'win-service-start', platform: 'windows', severity: 'high',
    test: win(/service control manager/i, ['7000', '7001', '7009', '7011', '7022', '7026']),
    title: { en: 'A service failed to start', fr: 'Un service n’a pas pu démarrer' },
    why: { en: 'The service did not reach the running state: wrong credentials, a missing dependency, a missing executable or a start that takes longer than the 30 s timeout.', fr: 'Le service n’a pas atteint l’état « en cours d’exécution » : identifiants erronés, dépendance manquante, exécutable absent ou démarrage plus long que le délai de 30 s.' },
    steps: {
      en: ['Read the error text in the message (e.g. “The system cannot find the file specified” = wrong binary path).', 'Check the Log On account and its password (services.msc → Properties → Log On).', 'Check dependencies: `sc qc "<service>"` then start them first.', 'For timeouts (7009/7011), find what slows the start (disk, network, antivirus) or raise `ServicesPipeTimeout` as a last resort.'],
      fr: ['Lisez le texte d’erreur dans le message (ex. « Le fichier spécifié est introuvable » = chemin du binaire erroné).', 'Vérifiez le compte d’ouverture de session et son mot de passe (services.msc → Propriétés → Connexion).', 'Vérifiez les dépendances : `sc qc "<service>"` puis démarrez-les d’abord.', 'Pour les délais dépassés (7009/7011), cherchez ce qui ralentit le démarrage (disque, réseau, antivirus) ou, en dernier recours, augmentez `ServicesPipeTimeout`.'],
    },
    query: winQuery,
  },
  {
    id: 'win-unexpected-shutdown', platform: 'windows', severity: 'high',
    test: (e) => win(/kernel-power/i, ['41'])(e) || win(/eventlog/i, ['6008'])(e),
    title: { en: 'Unexpected shutdown or reboot', fr: 'Arrêt ou redémarrage inattendu' },
    why: { en: 'Windows restarted without a clean shutdown: power loss, a hard reset, overheating or a system crash (blue screen).', fr: 'Windows a redémarré sans arrêt propre : coupure de courant, réinitialisation forcée, surchauffe ou plantage système (écran bleu).' },
    steps: {
      en: ['In event 41, a non-zero `BugcheckCode` means a blue screen: analyse `C:\\Windows\\Minidump` with WinDbg (`!analyze -v`).', 'A zero BugcheckCode points to power: check the PSU, UPS, cables and temperatures.', 'Update chipset, storage and graphics drivers and the BIOS/UEFI.', 'Disable overclocking and, on laptops, check the battery health.'],
      fr: ['Dans l’événement 41, un `BugcheckCode` non nul indique un écran bleu : analysez `C:\\Windows\\Minidump` avec WinDbg (`!analyze -v`).', 'Un BugcheckCode à zéro oriente vers l’alimentation : vérifiez l’alimentation, l’onduleur, les câbles et les températures.', 'Mettez à jour les pilotes chipset, stockage, graphique et le BIOS/UEFI.', 'Désactivez l’overclocking et, sur un portable, vérifiez l’état de la batterie.'],
    },
    query: winQuery,
  },
  {
    id: 'win-app-crash', platform: 'windows', severity: 'medium',
    test: win(/application error|application hang|windows error reporting/i, ['1000', '1001', '1002']),
    title: { en: 'Application crash', fr: 'Plantage d’application' },
    why: { en: 'A program crashed or stopped responding. The faulting module and exception code tell where it happened.', fr: 'Un programme a planté ou ne répondait plus. Le module fautif et le code d’exception indiquent où.' },
    steps: {
      en: ['Note the faulting module: the application’s own DLL points to the app, `ntdll.dll`/`KERNELBASE.dll` are generic, a third-party DLL (antivirus, overlay) is a suspect.', 'Exception 0xc0000005 = access violation; 0xe0434352 = .NET exception (see the .NET Runtime 1026 event next to it).', 'Update or repair the application and the Visual C++ / .NET runtimes.', 'Run `sfc /scannow` then `DISM /Online /Cleanup-Image /RestoreHealth` if system DLLs are involved.'],
      fr: ['Notez le module fautif : une DLL de l’application pointe vers l’application, `ntdll.dll`/`KERNELBASE.dll` sont génériques, une DLL tierce (antivirus, overlay) est suspecte.', 'Exception 0xc0000005 = violation d’accès ; 0xe0434352 = exception .NET (voir l’événement .NET Runtime 1026 juste à côté).', 'Mettez à jour ou réparez l’application et les runtimes Visual C++ / .NET.', 'Lancez `sfc /scannow` puis `DISM /Online /Cleanup-Image /RestoreHealth` si des DLL système sont en cause.'],
    },
    query: (e) => (e.win?.data.Data0 ? e.win.data.Data0 + ' crash ' : '') + (e.win?.data.Data3 ? 'faulting module ' + e.win.data.Data3 + ' ' : '') + (e.win?.data.Data6 || 'event ' + (e.win?.id ?? '')),
  },
  {
    id: 'win-logon-failure', platform: 'windows', severity: 'medium',
    test: win(/security-auditing/i, ['4625', '4771']),
    title: { en: 'Failed logons', fr: 'Échecs d’ouverture de session' },
    why: { en: 'Someone or something tried to log on with wrong credentials. Many failures from one address usually mean a brute-force attempt; failures from your own machines usually mean stale saved credentials.', fr: 'Quelqu’un ou quelque chose a tenté de se connecter avec de mauvais identifiants. Beaucoup d’échecs depuis une même adresse indiquent souvent une attaque par force brute ; depuis vos propres machines, plutôt des identifiants enregistrés périmés.' },
    steps: {
      en: ['Read `Status`/`SubStatus`: 0xC000006A wrong password, 0xC0000064 unknown user, 0xC0000234 account locked, 0xC0000072 account disabled.', 'Group by `IpAddress` (click the value in the fields to filter): an Internet address means exposed RDP/SMB.', 'Never expose RDP directly: use a VPN or a gateway, enable NLA and MFA, set an account lockout policy.', 'For internal sources, look for services, scheduled tasks or mapped drives still using an old password.'],
      fr: ['Lisez `Status`/`SubStatus` : 0xC000006A mot de passe erroné, 0xC0000064 utilisateur inconnu, 0xC0000234 compte verrouillé, 0xC0000072 compte désactivé.', 'Regroupez par `IpAddress` (cliquez la valeur dans les champs pour filtrer) : une adresse Internet signifie un RDP/SMB exposé.', 'N’exposez jamais RDP directement : passez par un VPN ou une passerelle, activez NLA et MFA, définissez une stratégie de verrouillage de compte.', 'Pour une source interne, cherchez des services, tâches planifiées ou lecteurs réseau qui utilisent encore un ancien mot de passe.'],
    },
    query: (e) => 'Event ID ' + (e.win?.id ?? '4625') + ' logon failure status ' + (e.win?.data.SubStatus || e.win?.data.Status || ''),
  },
  {
    id: 'win-lockout', platform: 'windows', severity: 'medium',
    test: win(/security-auditing/i, ['4740']),
    title: { en: 'Account locked out', fr: 'Compte verrouillé' },
    why: { en: 'Too many failed logons locked the account. The caller computer in the event tells where the bad attempts came from.', fr: 'Trop d’échecs de connexion ont verrouillé le compte. L’ordinateur appelant indiqué dans l’événement montre d’où venaient les tentatives.' },
    steps: {
      en: ['On the caller computer, look for saved credentials (Credential Manager), mapped drives, services and scheduled tasks using this account.', 'Check phones and mail clients still configured with the old password.', 'Unlock with `Unlock-ADAccount <user>` once the source is fixed.'],
      fr: ['Sur l’ordinateur appelant, cherchez les identifiants enregistrés (Gestionnaire d’identification), lecteurs réseau, services et tâches planifiées utilisant ce compte.', 'Vérifiez les téléphones et clients de messagerie encore configurés avec l’ancien mot de passe.', 'Déverrouillez avec `Unlock-ADAccount <utilisateur>` une fois la source corrigée.'],
    },
    query: () => 'Event ID 4740 account lockout find source',
  },
  {
    id: 'win-disk', platform: 'windows', severity: 'high',
    test: (e) => win(/^disk$|\\disk$/i, ['7', '11', '51', '153'])(e) || win(/stor(ahci|nvme|port)|iastor/i, ['129'])(e) || win(/ntfs/i, ['55', '98'])(e),
    title: { en: 'Disk or file-system errors', fr: 'Erreurs de disque ou de système de fichiers' },
    why: { en: 'The storage stack retried or failed I/O, or NTFS found corruption. This can be a failing drive, a bad cable, a controller driver issue or a power problem.', fr: 'La pile de stockage a retenté ou échoué des E/S, ou NTFS a détecté une corruption : disque défaillant, câble, pilote de contrôleur ou alimentation.' },
    steps: {
      en: ['Back up important data now.', 'Check SMART: `Get-PhysicalDisk | Get-StorageReliabilityCounter | Format-List` or a tool such as CrystalDiskInfo.', 'Run `chkdsk C: /scan` (then `/f` at the next reboot if errors are found).', 'Update the storage controller driver and the SSD firmware; reseat or replace SATA cables.'],
      fr: ['Sauvegardez dès maintenant les données importantes.', 'Vérifiez le SMART : `Get-PhysicalDisk | Get-StorageReliabilityCounter | Format-List` ou un outil comme CrystalDiskInfo.', 'Lancez `chkdsk C: /scan` (puis `/f` au prochain redémarrage si des erreurs sont trouvées).', 'Mettez à jour le pilote du contrôleur et le firmware du SSD ; rebranchez ou remplacez les câbles SATA.'],
    },
    query: winQuery,
  },
  {
    id: 'win-whea', platform: 'windows', severity: 'high',
    test: win(/whea-logger/i, ['17', '18', '19', '47']),
    title: { en: 'Hardware error reported (WHEA)', fr: 'Erreur matérielle signalée (WHEA)' },
    why: { en: 'The CPU, memory or a PCIe device reported a hardware error. Corrected errors (17, 19, 47) are warnings; fatal ones (18) crash the machine.', fr: 'Le processeur, la mémoire ou un périphérique PCIe a signalé une erreur matérielle. Les erreurs corrigées (17, 19, 47) sont des avertissements ; les fatales (18) font planter la machine.' },
    steps: {
      en: ['Read the component in the event (Processor Core, Memory, PCI Express Root Port…).', 'Disable overclocking / XMP and update the BIOS.', 'Test memory (Windows Memory Diagnostic or MemTest86) and check temperatures.', 'For PCIe errors, update the device driver or try another slot.'],
      fr: ['Lisez le composant indiqué dans l’événement (cœur de processeur, mémoire, port PCI Express…).', 'Désactivez l’overclocking / XMP et mettez à jour le BIOS.', 'Testez la mémoire (Diagnostic de mémoire Windows ou MemTest86) et surveillez les températures.', 'Pour une erreur PCIe, mettez à jour le pilote du périphérique ou changez de slot.'],
    },
    query: winQuery,
  },
  {
    id: 'win-dcom', platform: 'windows', severity: 'low',
    test: win(/distributedcom/i, ['10016', '10010']),
    title: { en: 'DCOM permission warnings', fr: 'Avertissements d’autorisation DCOM' },
    why: { en: 'Event 10016 is logged by many built-in components and is usually harmless: Microsoft recommends ignoring it unless a feature is actually broken.', fr: 'L’événement 10016 est émis par de nombreux composants intégrés et est généralement sans gravité : Microsoft recommande de l’ignorer si aucune fonctionnalité n’est cassée.' },
    steps: {
      en: ['Ignore it if nothing is broken.', 'Otherwise, note the CLSID/AppID and grant Local Activation in Component Services (dcomcnfg) to the account named in the event.'],
      fr: ['Ignorez-le si rien n’est cassé.', 'Sinon, notez le CLSID/AppID et accordez l’activation locale dans Services de composants (dcomcnfg) au compte cité dans l’événement.'],
    },
    query: () => 'DCOM event 10016 safe to ignore',
  },
  {
    id: 'win-network', platform: 'network', severity: 'medium',
    test: (e) => win(/dns client/i, ['1014'])(e) || win(/netlogon/i, ['5719'])(e) || win(/grouppolicy/i, ['1129'])(e),
    title: { en: 'Name resolution or domain controller unreachable', fr: 'Résolution DNS ou contrôleur de domaine injoignable' },
    why: { en: 'The machine could not resolve names or reach a domain controller, often at boot before the network is ready, or because DNS points to the wrong server.', fr: 'La machine n’a pas pu résoudre de noms ou joindre un contrôleur de domaine, souvent au démarrage avant que le réseau soit prêt, ou parce que le DNS pointe vers le mauvais serveur.' },
    steps: {
      en: ['Check the DNS servers: `Get-DnsClientServerAddress` (domain members must use the domain controllers).', 'Test: `Resolve-DnsName <domain>` and `nltest /dsgetdc:<domain>`.', 'If it only happens at boot, enable “Always wait for the network at computer startup and logon”.', 'Update the network adapter driver and disable its power saving.'],
      fr: ['Vérifiez les serveurs DNS : `Get-DnsClientServerAddress` (un membre du domaine doit utiliser les contrôleurs de domaine).', 'Testez : `Resolve-DnsName <domaine>` et `nltest /dsgetdc:<domaine>`.', 'Si cela n’arrive qu’au démarrage, activez « Toujours attendre le réseau lors du démarrage de l’ordinateur et de l’ouverture de session ».', 'Mettez à jour le pilote de la carte réseau et désactivez son économie d’énergie.'],
    },
    query: winQuery,
  },
  {
    id: 'win-tls', platform: 'network', severity: 'medium',
    test: win(/schannel/i, ['36871', '36874', '36887', '36888']),
    title: { en: 'TLS handshake errors (Schannel)', fr: 'Erreurs de négociation TLS (Schannel)' },
    why: { en: 'A TLS connection failed: no common protocol or cipher, an invalid or expired certificate, or a remote party closing the connection.', fr: 'Une connexion TLS a échoué : pas de protocole ou d’algorithme commun, certificat invalide ou expiré, ou fermeture par l’autre partie.' },
    steps: {
      en: ['Read the alert code (e.g. 40 handshake failure, 46/48 certificate problem, 70 protocol version).', 'Make sure TLS 1.2/1.3 is enabled on both sides (and in .NET apps: `SchUseStrongCrypto`).', 'Check the certificate chain and expiry of the server involved.'],
      fr: ['Lisez le code d’alerte (ex. 40 échec de négociation, 46/48 problème de certificat, 70 version de protocole).', 'Vérifiez que TLS 1.2/1.3 est activé des deux côtés (et pour les applis .NET : `SchUseStrongCrypto`).', 'Contrôlez la chaîne de certificats et la date d’expiration du serveur concerné.'],
    },
    query: (e) => 'Schannel event ' + (e.win?.id ?? '') + ' ' + (e.msg.match(/alert[^.]{0,40}/i)?.[0] ?? ''),
  },
  {
    id: 'win-update', platform: 'windows', severity: 'medium',
    test: win(/windowsupdateclient/i, ['20']),
    title: { en: 'Windows Update failed', fr: 'Échec de Windows Update' },
    why: { en: 'An update could not be installed. The hexadecimal error code identifies the cause.', fr: 'Une mise à jour n’a pas pu être installée. Le code d’erreur hexadécimal en indique la cause.' },
    steps: {
      en: ['Search the error code (0x8…) shown in the message.', 'Run `DISM /Online /Cleanup-Image /RestoreHealth` then `sfc /scannow`.', 'Free disk space on C: and retry; as a last resort reset the SoftwareDistribution folder.'],
      fr: ['Recherchez le code d’erreur (0x8…) affiché dans le message.', 'Lancez `DISM /Online /Cleanup-Image /RestoreHealth` puis `sfc /scannow`.', 'Libérez de l’espace sur C: et réessayez ; en dernier recours, réinitialisez le dossier SoftwareDistribution.'],
    },
    query: (e) => 'Windows Update error ' + (e.msg.match(/0x[0-9a-f]{8}/i)?.[0] ?? 'event 20'),
  },
  {
    id: 'win-memory', platform: 'windows', severity: 'high',
    test: win(/resource-exhaustion/i, ['2004']),
    title: { en: 'Low virtual memory', fr: 'Mémoire virtuelle insuffisante' },
    why: { en: 'The commit charge reached the limit; the event lists the processes using the most memory, often a leaking one.', fr: 'La charge validée a atteint la limite ; l’événement liste les processus les plus gourmands, souvent l’un d’eux fuit.' },
    steps: {
      en: ['Read the top consumers listed in the event.', 'Watch that process over time (Task Manager → Commit size, or Performance Monitor).', 'Update or restart the leaking software; enlarge the page file if it was reduced.'],
      fr: ['Lisez les plus gros consommateurs listés dans l’événement.', 'Surveillez ce processus dans le temps (Gestionnaire des tâches → Taille validée, ou Analyseur de performances).', 'Mettez à jour ou redémarrez le logiciel qui fuit ; agrandissez le fichier d’échange s’il a été réduit.'],
    },
    query: () => 'Resource-Exhaustion-Detector 2004 low virtual memory',
  },
  {
    id: 'win-log-cleared', platform: 'windows', severity: 'high',
    test: win(/eventlog/i, ['1102']),
    title: { en: 'Security log cleared', fr: 'Journal de sécurité effacé' },
    why: { en: 'Someone cleared the security log. Unless it was planned maintenance, this is a classic sign of an attacker covering their tracks.', fr: 'Quelqu’un a effacé le journal de sécurité. Sauf maintenance prévue, c’est un signe classique d’un attaquant qui efface ses traces.' },
    steps: {
      en: ['Identify the account in the event and confirm it was intentional.', 'Review logons (4624/4625) and new services (7045) around that time.', 'Forward logs to a central server so they cannot be wiped locally.'],
      fr: ['Identifiez le compte cité dans l’événement et vérifiez que c’était voulu.', 'Examinez les connexions (4624/4625) et nouveaux services (7045) autour de ce moment.', 'Centralisez les journaux sur un serveur pour qu’ils ne puissent pas être effacés localement.'],
    },
    query: () => 'Event ID 1102 audit log cleared investigation',
  },
  {
    id: 'win-defender', platform: 'windows', severity: 'high',
    test: win(/windows defender/i, ['1116', '1117']),
    title: { en: 'Malware detected', fr: 'Logiciel malveillant détecté' },
    why: { en: 'Microsoft Defender detected a threat (1116) and took an action (1117).', fr: 'Microsoft Defender a détecté une menace (1116) et a agi (1117).' },
    steps: {
      en: ['Read the threat name, path and action in the event.', 'Run a full scan and an offline scan; check how the file arrived (download, USB, mail).', 'If the action failed, isolate the machine.'],
      fr: ['Lisez le nom de la menace, le chemin et l’action dans l’événement.', 'Lancez une analyse complète et une analyse hors ligne ; cherchez comment le fichier est arrivé (téléchargement, clé USB, mail).', 'Si l’action a échoué, isolez la machine.'],
    },
    query: winQuery,
  },
  {
    id: 'win-time', platform: 'windows', severity: 'low',
    test: win(/time-service/i, ['129', '134', '36', '47']),
    title: { en: 'Time synchronization problem', fr: 'Problème de synchronisation de l’heure' },
    why: { en: 'The Windows Time service could not reach a time source. A clock that drifts breaks Kerberos and TLS.', fr: 'Le service de temps Windows n’a pas pu joindre une source de temps. Une horloge qui dérive casse Kerberos et TLS.' },
    steps: {
      en: ['Check the configuration: `w32tm /query /status` and `w32tm /query /source`.', 'Force a resync: `w32tm /resync`; allow UDP 123 outbound.'],
      fr: ['Vérifiez la configuration : `w32tm /query /status` et `w32tm /query /source`.', 'Forcez une resynchronisation : `w32tm /resync` ; autorisez l’UDP 123 sortant.'],
    },
    query: winQuery,
  },

  {
    id: 'win-task', platform: 'windows', severity: 'medium',
    test: win(/taskscheduler/i, ['101', '103', '111', '202', '203', '329']),
    title: { en: 'Scheduled task failed', fr: 'Échec d’une tâche planifiée' },
    why: { en: 'Task Scheduler could not start a task or its action, the action returned an error, or the task was stopped (timeout, manual stop).', fr: 'Le Planificateur de tâches n’a pas pu démarrer une tâche ou son action, l’action a renvoyé une erreur, ou la tâche a été arrêtée (délai, arrêt manuel).' },
    steps: {
      en: ['Read the result code in the event: 0x1 generic failure of the program, 0x2 file not found, 0x41301 still running, 0x8007052E wrong credentials.', 'Check the account the task runs as (password changed, “Log on as a batch job” right).', 'Run the same command by hand in a console opened with that account.', 'Review “Start in”, the triggers and “Stop the task if it runs longer than”.'],
      fr: ['Lisez le code de résultat dans l’événement : 0x1 échec générique du programme, 0x2 fichier introuvable, 0x41301 encore en cours, 0x8007052E identifiants erronés.', 'Vérifiez le compte d’exécution de la tâche (mot de passe changé, droit « Ouvrir une session en tant que tâche »).', 'Lancez la même commande à la main dans une console ouverte avec ce compte.', 'Revoyez « Commencer dans », les déclencheurs et « Arrêter la tâche si elle s’exécute plus de ».'],
    },
    query: (e) => 'Task Scheduler event ' + (e.win?.id ?? '') + ' ' + (e.win?.data.ResultCode || e.msg.match(/0x[0-9a-f]+/i)?.[0] || 'task failed'),
  },
  {
    id: 'win-sql-login', platform: 'db', severity: 'medium',
    test: win(/^MSSQL(SERVER|\$.+)$/i, ['18456', '17806', '17836', '18452']),
    title: { en: 'SQL Server login failed', fr: 'Échec de connexion à SQL Server' },
    why: { en: 'SQL Server refused a connection. The “State” number in the message tells why (wrong password, disabled login, database unavailable, Windows authentication problem).', fr: 'SQL Server a refusé une connexion. Le numéro « State » du message indique pourquoi (mot de passe erroné, connexion désactivée, base indisponible, problème d’authentification Windows).' },
    steps: {
      en: ['Read the State: 2 or 5 unknown login, 8 wrong password, 7 login disabled, 38 or 40 database not accessible, 58 SQL authentication not enabled.', 'Many failures from one client usually mean an application or service still using an old password.', 'Errors 17806 / 18452 (SSPI): check the SPN of the SQL service account (`setspn -L <account>`) and the clock.'],
      fr: ['Lisez le State : 2 ou 5 connexion inconnue, 8 mot de passe erroné, 7 connexion désactivée, 38 ou 40 base inaccessible, 58 authentification SQL non activée.', 'Beaucoup d’échecs depuis un même client indiquent souvent une application ou un service utilisant encore un ancien mot de passe.', 'Erreurs 17806 / 18452 (SSPI) : vérifiez le SPN du compte de service SQL (`setspn -L <compte>`) et l’horloge.'],
    },
    query: (e) => 'SQL Server error ' + (e.win?.id ?? '18456') + ' ' + (e.msg.match(/State:? ?\d+/i)?.[0] ?? 'login failed state'),
  },
  {
    id: 'win-sql-storage', platform: 'db', severity: 'high',
    test: win(/^MSSQL(SERVER|\$.+)$/i, ['823', '824', '825', '9002', '1105', '3041', '701', '17883']),
    title: { en: 'SQL Server storage or resource error', fr: 'Erreur de stockage ou de ressources SQL Server' },
    why: { en: '823 / 824 / 825 are I/O errors on database files (possible corruption); 9002 is a full transaction log; 1105 a full filegroup; 3041 a failed backup; 701 lack of memory.', fr: '823 / 824 / 825 sont des erreurs d’E/S sur les fichiers de base (corruption possible) ; 9002 un journal de transactions plein ; 1105 un groupe de fichiers plein ; 3041 une sauvegarde échouée ; 701 un manque de mémoire.' },
    steps: {
      en: ['823 / 824 / 825: run `DBCC CHECKDB` and check the disk and controller in the System log; restore from a backup if corruption is confirmed.', '9002: find why the log cannot be truncated (`SELECT name, log_reuse_wait_desc FROM sys.databases`), then back up the log or free space.', '1105: free disk space or let the files grow.', '3041: read the SQL Server error log just before for the real cause (path, permissions, space).'],
      fr: ['823 / 824 / 825 : lancez `DBCC CHECKDB` et vérifiez disque et contrôleur dans le journal Système ; restaurez une sauvegarde si la corruption est confirmée.', '9002 : cherchez pourquoi le journal ne peut pas être tronqué (`SELECT name, log_reuse_wait_desc FROM sys.databases`), puis sauvegardez le journal ou libérez de l’espace.', '1105 : libérez de l’espace disque ou autorisez la croissance des fichiers.', '3041 : lisez le journal d’erreurs SQL Server juste avant pour la cause réelle (chemin, droits, espace).'],
    },
    query: (e) => 'SQL Server error ' + (e.win?.id ?? ''),
  },
  {
    id: 'win-hyperv', platform: 'windows', severity: 'high',
    test: win(/hyper-v-(vmms|worker|synthstor|hypervisor|vmswitch)/i, ['16060', '18590', '15130', '14050', '12010', '12030']),
    title: { en: 'Hyper-V virtual machine problem', fr: 'Problème de machine virtuelle Hyper-V' },
    why: { en: 'A virtual machine failed to start, hit a fatal error, or was paused because the host volume holding its disks is full (16060).', fr: 'Une machine virtuelle n’a pas pu démarrer, a rencontré une erreur fatale, ou a été mise en pause car le volume hôte de ses disques est plein (16060).' },
    steps: {
      en: ['16060: free space on the volume holding the VHDX files and checkpoints, then resume the VM.', 'Start failures: check that the virtual disks and the configuration path are reachable and that the VM’s account has rights on them.', 'Look for old checkpoints (`Get-VMSnapshot *`): they grow the differencing disks.', 'Fatal errors (18590): read the bug check code in the event and update integration services and the host.'],
      fr: ['16060 : libérez de l’espace sur le volume des fichiers VHDX et des points de contrôle, puis reprenez la machine.', 'Échecs de démarrage : vérifiez que les disques virtuels et le chemin de configuration sont accessibles et que le compte de la machine a les droits dessus.', 'Cherchez d’anciens points de contrôle (`Get-VMSnapshot *`) : ils font grossir les disques de différenciation.', 'Erreurs fatales (18590) : lisez le code d’arrêt dans l’événement et mettez à jour les services d’intégration et l’hôte.'],
    },
    query: winQuery,
  },
  {
    id: 'win-rdp', platform: 'network', severity: 'low',
    test: (e) => win(/^TermDD$/i, ['50', '56'])(e) || win(/rdpcorets/i, ['140'])(e),
    title: { en: 'Remote Desktop connection errors', fr: 'Erreurs de connexion Bureau à distance' },
    why: { en: 'RDP sessions were dropped at the protocol level or failed to authenticate. On a server exposed to the Internet these are usually scanners; on an internal one, network or encryption mismatches.', fr: 'Des sessions RDP ont été coupées au niveau du protocole ou n’ont pas pu s’authentifier. Sur un serveur exposé à Internet, ce sont souvent des scanners ; en interne, un problème de réseau ou de chiffrement.' },
    steps: {
      en: ['Check where the connections come from (client address in the event) and whether port 3389 is reachable from the Internet.', 'Put RDP behind a VPN or an RD Gateway and require Network Level Authentication.', 'For internal clients, update the RDP client and the network driver; look for packet loss or an MTU problem.'],
      fr: ['Regardez d’où viennent les connexions (adresse du client dans l’événement) et si le port 3389 est joignable depuis Internet.', 'Placez RDP derrière un VPN ou une passerelle Bureau à distance et exigez l’authentification au niveau du réseau.', 'Pour des clients internes, mettez à jour le client RDP et le pilote réseau ; cherchez des pertes de paquets ou un problème de MTU.'],
    },
    query: winQuery,
  },
  {
    id: 'win-bitlocker', platform: 'windows', severity: 'medium',
    test: win(/bitlocker-api/i, ['846', '851', '853', '854']),
    title: { en: 'BitLocker could not encrypt or escrow its key', fr: 'BitLocker n’a pas pu chiffrer ou sauvegarder sa clé' },
    why: { en: 'Automatic drive encryption did not start (TPM or Secure Boot requirement not met), or the recovery key could not be saved to the directory.', fr: 'Le chiffrement automatique du lecteur n’a pas démarré (exigence TPM ou démarrage sécurisé non remplie), ou la clé de récupération n’a pas pu être enregistrée dans l’annuaire.' },
    steps: {
      en: ['Check the state: `manage-bde -status` and `Get-Tpm`.', '851 / 853 / 854: enable TPM and Secure Boot in the firmware, remove bootable media, then retry.', '846: check connectivity to the directory, then back up the key again (`BackupToAAD-BitLockerKeyProtector` or `manage-bde -protectors -adbackup`).'],
      fr: ['Vérifiez l’état : `manage-bde -status` et `Get-Tpm`.', '851 / 853 / 854 : activez le TPM et le démarrage sécurisé dans le microprogramme, retirez tout média de démarrage, puis réessayez.', '846 : vérifiez la connexion à l’annuaire, puis sauvegardez de nouveau la clé (`BackupToAAD-BitLockerKeyProtector` ou `manage-bde -protectors -adbackup`).'],
    },
    query: winQuery,
  },
  {
    id: 'win-dns-server', platform: 'network', severity: 'high',
    test: win(/dns-server-service/i, ['4000', '4007', '4013', '4015']),
    title: { en: 'DNS server cannot read Active Directory', fr: 'Le serveur DNS n’arrive pas à lire Active Directory' },
    why: { en: 'The DNS service could not load its zones from Active Directory: the directory is not ready yet (common at boot, 4013), or it is unreachable or damaged.', fr: 'Le service DNS n’a pas pu charger ses zones depuis Active Directory : l’annuaire n’est pas encore prêt (fréquent au démarrage, 4013), ou il est injoignable ou endommagé.' },
    steps: {
      en: ['A single 4013 at boot that clears by itself is normal on a lone domain controller.', 'Otherwise check replication (`repadmin /replsummary`) and that the server’s DNS client points to another DC first, then to itself.', 'Run `dcdiag /test:dns /v`.'],
      fr: ['Un seul 4013 au démarrage, qui disparaît de lui-même, est normal sur un contrôleur de domaine isolé.', 'Sinon, vérifiez la réplication (`repadmin /replsummary`) et que le client DNS du serveur pointe d’abord vers un autre contrôleur, puis vers lui-même.', 'Lancez `dcdiag /test:dns /v`.'],
    },
    query: winQuery,
  },
  {
    id: 'win-dhcp', platform: 'network', severity: 'high',
    test: win(/dhcp-server/i, ['1046', '1059', '1063', '1020']),
    title: { en: 'DHCP server not authorised or out of addresses', fr: 'Serveur DHCP non autorisé ou à court d’adresses' },
    why: { en: '1046 / 1059: the DHCP server is not authorised in Active Directory and does not serve clients. 1020 / 1063: a scope is nearly or completely out of addresses.', fr: '1046 / 1059 : le serveur DHCP n’est pas autorisé dans Active Directory et ne sert pas les clients. 1020 / 1063 : une étendue est presque ou totalement à court d’adresses.' },
    steps: {
      en: ['Authorise the server: `Add-DhcpServerInDC`, then restart the DHCP Server service.', 'Scope usage: `Get-DhcpServerv4ScopeStatistics`.', 'Shorten the lease duration, enlarge the scope, or remove stale leases and reservations.'],
      fr: ['Autorisez le serveur : `Add-DhcpServerInDC`, puis redémarrez le service Serveur DHCP.', 'Occupation des étendues : `Get-DhcpServerv4ScopeStatistics`.', 'Raccourcissez la durée des baux, agrandissez l’étendue, ou supprimez baux et réservations obsolètes.'],
    },
    query: winQuery,
  },
  {
    id: 'win-print', platform: 'windows', severity: 'low',
    test: win(/printservice/i, ['372', '315', '808', '215']),
    title: { en: 'Printing or printer driver error', fr: 'Erreur d’impression ou de pilote d’imprimante' },
    why: { en: 'A document failed to print (372), a printer could not be shared (315), or a driver could not be loaded or installed (808, 215).', fr: 'Un document n’a pas pu être imprimé (372), une imprimante n’a pas pu être partagée (315), ou un pilote n’a pas pu être chargé ou installé (808, 215).' },
    steps: {
      en: ['372: read the Win32 error code in the event; restart the Print Spooler and clear `C:\\Windows\\System32\\spool\\PRINTERS`.', 'Driver errors: reinstall the manufacturer’s current driver, preferably a type 4 or a universal one.', 'Since the 2021 “PrintNightmare” fixes, installing a driver from a print server requires administrator rights: deploy drivers centrally.'],
      fr: ['372 : lisez le code d’erreur Win32 dans l’événement ; redémarrez le Spouleur d’impression et videz `C:\\Windows\\System32\\spool\\PRINTERS`.', 'Erreurs de pilote : réinstallez le pilote actuel du fabricant, de préférence de type 4 ou universel.', 'Depuis les correctifs « PrintNightmare » de 2021, installer un pilote depuis un serveur d’impression demande des droits d’administrateur : déployez les pilotes de façon centralisée.'],
    },
    query: winQuery,
  },

  // ---------------- Linux / système ----------------
  {
    id: 'oom', platform: 'linux', severity: 'high',
    test: txt(/out of memory|oom-kill|oom_reaper|Killed process \d+|invoked oom-killer|memory cgroup out of memory/i, true),
    title: { en: 'Out of memory: a process was killed', fr: 'Mémoire épuisée : un processus a été tué' },
    why: { en: 'The kernel ran out of memory (or a container hit its memory limit) and the OOM killer terminated a process.', fr: 'Le noyau a manqué de mémoire (ou un conteneur a atteint sa limite) et l’OOM killer a tué un processus.' },
    steps: {
      en: ['Find the victim and the biggest consumers: `dmesg -T | grep -iE "oom|killed process"`.', 'Check memory over time: `free -h`, `vmstat 5`, or your monitoring.', 'Containers: raise the limit (`docker update --memory`) or fix the leak; Java/Node: cap the heap below the limit.', 'Add swap or RAM if the workload is legitimately bigger.'],
      fr: ['Trouvez la victime et les plus gros consommateurs : `dmesg -T | grep -iE "oom|killed process"`.', 'Suivez la mémoire dans le temps : `free -h`, `vmstat 5` ou votre supervision.', 'Conteneurs : augmentez la limite (`docker update --memory`) ou corrigez la fuite ; Java/Node : bornez le tas sous la limite.', 'Ajoutez du swap ou de la RAM si la charge est légitimement plus grosse.'],
    },
    query: () => 'linux oom-killer killed process how to find cause',
  },
  {
    id: 'segfault', platform: 'linux', severity: 'high',
    test: txt(/segfault at|general protection fault|core dumped|SIGSEGV|signal 11/i, true),
    title: { en: 'Process crashed (segmentation fault)', fr: 'Processus planté (erreur de segmentation)' },
    why: { en: 'A program accessed invalid memory: a bug, an incompatible library, or more rarely faulty RAM.', fr: 'Un programme a accédé à une mémoire invalide : bogue, bibliothèque incompatible ou, plus rarement, RAM défectueuse.' },
    steps: {
      en: ['List crashes: `coredumpctl list` then `coredumpctl info <PID>` for the backtrace.', 'Update the package and its libraries; check for mixed versions after a partial upgrade.', 'If many unrelated programs segfault, test the RAM (memtest86+).'],
      fr: ['Listez les plantages : `coredumpctl list` puis `coredumpctl info <PID>` pour la pile d’appels.', 'Mettez à jour le paquet et ses bibliothèques ; vérifiez les versions mélangées après une mise à jour partielle.', 'Si plusieurs programmes sans rapport plantent, testez la RAM (memtest86+).'],
    },
    query: (e) => 'segfault ' + (e.source ?? '') + ' ' + (e.msg.match(/error \d+ in [\w.+-]+/)?.[0] ?? ''),
  },
  {
    id: 'ssh-bruteforce', platform: 'linux', severity: 'medium',
    test: txt(/Failed password|Invalid user|authentication failure|maximum authentication attempts|Connection closed by authenticating user|Disconnected from invalid user/i, true),
    title: { en: 'SSH login attempts failing', fr: 'Tentatives de connexion SSH en échec' },
    why: { en: 'Failed SSH logins, typically from bots scanning the Internet for weak passwords.', fr: 'Connexions SSH échouées, généralement des robots qui scannent Internet à la recherche de mots de passe faibles.' },
    steps: {
      en: ['Disable password login: `PasswordAuthentication no` and `PermitRootLogin no` in `/etc/ssh/sshd_config`, keys only.', 'Install fail2ban (or CrowdSec) to ban repeat offenders.', 'Restrict SSH by firewall to known addresses or put it behind a VPN.', 'Check no attempt succeeded: `grep "Accepted" /var/log/auth.log` or `journalctl -u ssh | grep Accepted`.'],
      fr: ['Désactivez la connexion par mot de passe : `PasswordAuthentication no` et `PermitRootLogin no` dans `/etc/ssh/sshd_config`, clés uniquement.', 'Installez fail2ban (ou CrowdSec) pour bannir les récidivistes.', 'Restreignez SSH par pare-feu aux adresses connues ou placez-le derrière un VPN.', 'Vérifiez qu’aucune tentative n’a réussi : `grep "Accepted" /var/log/auth.log` ou `journalctl -u ssh | grep Accepted`.'],
    },
    query: () => 'sshd failed password brute force fail2ban',
  },
  {
    id: 'disk-full', platform: 'linux', severity: 'high',
    test: txt(/No space left on device|ENOSPC|disk quota exceeded|espace disque insuffisant|filesystem is full|disk full/i, true),
    title: { en: 'Disk full', fr: 'Disque plein' },
    why: { en: 'A write failed because the file system has no free blocks (or no free inodes).', fr: 'Une écriture a échoué car le système de fichiers n’a plus de blocs (ou d’inodes) libres.' },
    steps: {
      en: ['Check space and inodes: `df -h` and `df -i`.', 'Find what grew: `sudo du -xh / --max-depth=2 | sort -h | tail -20`.', 'Usual suspects: logs (`journalctl --vacuum-size=500M`, logrotate), Docker (`docker system df`, `docker system prune`), old kernels, caches.', 'Deleted files still open keep their space: `lsof +L1`.'],
      fr: ['Vérifiez l’espace et les inodes : `df -h` et `df -i`.', 'Trouvez ce qui a grossi : `sudo du -xh / --max-depth=2 | sort -h | tail -20`.', 'Suspects habituels : journaux (`journalctl --vacuum-size=500M`, logrotate), Docker (`docker system df`, `docker system prune`), anciens noyaux, caches.', 'Les fichiers supprimés encore ouverts gardent leur place : `lsof +L1`.'],
    },
    query: () => 'No space left on device find large files linux',
  },
  {
    id: 'permission', platform: 'linux', severity: 'medium',
    // Erreurs seulement : en simple alerte, c'est souvent un refus attendu
    test: (e, t) => (e.lv === 'error' || e.lv === 'fatal') && /Permission denied|EACCES|Operation not permitted|EPERM|Access is denied|accès refusé/i.test(t),
    title: { en: 'Permission denied', fr: 'Permission refusée' },
    why: { en: 'The process is not allowed to access a file, socket or operation: wrong owner or mode, wrong user, or a security module (SELinux, AppArmor).', fr: 'Le processus n’a pas le droit d’accéder à un fichier, une socket ou une opération : propriétaire ou droits erronés, mauvais utilisateur, ou module de sécurité (SELinux, AppArmor).' },
    steps: {
      en: ['Check the whole path: `namei -l /path/to/file`.', 'Check which user runs the process: `ps -o user= -p <PID>` or `User=` in the systemd unit.', 'Look for denials: `ausearch -m avc -ts recent` (SELinux) or `dmesg | grep -i apparmor`.', 'Docker volumes: match the container UID with the host directory owner.'],
      fr: ['Vérifiez tout le chemin : `namei -l /chemin/du/fichier`.', 'Vérifiez l’utilisateur du processus : `ps -o user= -p <PID>` ou `User=` dans l’unité systemd.', 'Cherchez les refus : `ausearch -m avc -ts recent` (SELinux) ou `dmesg | grep -i apparmor`.', 'Volumes Docker : alignez l’UID du conteneur avec le propriétaire du dossier hôte.'],
    },
    query: (e) => 'Permission denied ' + (e.source ?? ''),
  },
  {
    id: 'too-many-files', platform: 'linux', severity: 'medium',
    test: txt(/Too many open files|EMFILE|ENFILE/i, true),
    title: { en: 'Too many open files', fr: 'Trop de fichiers ouverts' },
    why: { en: 'The process reached its file-descriptor limit, often because of a connection or file leak, or a limit that is too low.', fr: 'Le processus a atteint sa limite de descripteurs de fichiers, souvent à cause d’une fuite de connexions ou de fichiers, ou d’une limite trop basse.' },
    steps: {
      en: ['Count open descriptors: `ls /proc/<PID>/fd | wc -l` and compare with `cat /proc/<PID>/limits`.', 'Raise the limit: `LimitNOFILE=65535` in the systemd unit, or `ulimit -n`.', 'If the count keeps growing, look for unclosed sockets/files in the code.'],
      fr: ['Comptez les descripteurs : `ls /proc/<PID>/fd | wc -l` et comparez avec `cat /proc/<PID>/limits`.', 'Augmentez la limite : `LimitNOFILE=65535` dans l’unité systemd, ou `ulimit -n`.', 'Si le nombre ne cesse d’augmenter, cherchez des sockets/fichiers jamais fermés dans le code.'],
    },
    query: () => 'Too many open files LimitNOFILE',
  },
  {
    id: 'port-in-use', platform: 'linux', severity: 'medium',
    test: txt(/address already in use|EADDRINUSE|port is already allocated|bind\(\) to .* failed|Only one usage of each socket address/i, true),
    title: { en: 'Port already in use', fr: 'Port déjà utilisé' },
    why: { en: 'The program cannot listen on its port because another process or container already uses it.', fr: 'Le programme ne peut pas écouter sur son port car un autre processus ou conteneur l’utilise déjà.' },
    steps: {
      en: ['Find who listens: `sudo ss -ltnp | grep :<port>` (Windows: `netstat -ano | findstr :<port>`).', 'Docker: `docker ps --format "{{.Names}} {{.Ports}}"`.', 'Stop the old instance or change the port mapping.'],
      fr: ['Trouvez qui écoute : `sudo ss -ltnp | grep :<port>` (Windows : `netstat -ano | findstr :<port>`).', 'Docker : `docker ps --format "{{.Names}} {{.Ports}}"`.', 'Arrêtez l’ancienne instance ou changez le mappage de port.'],
    },
    query: () => 'address already in use find process listening on port',
  },
  {
    id: 'systemd-failed', platform: 'linux', severity: 'high',
    test: txt(/Failed to start|failed with result|Main process exited, code=|Start request repeated too quickly|entered failed state/i, true),
    title: { en: 'A systemd unit failed', fr: 'Une unité systemd a échoué' },
    why: { en: 'A service did not start or exited with an error; systemd may have given up after repeated restarts.', fr: 'Un service n’a pas démarré ou s’est arrêté sur une erreur ; systemd a pu abandonner après des redémarrages répétés.' },
    steps: {
      en: ['`systemctl status <unit>` then `journalctl -u <unit> -b --no-pager | tail -50` for the real error.', 'Check `ExecStart` paths, the environment file and permissions; `systemd-analyze verify <unit>`.', 'After fixing: `systemctl reset-failed <unit> && systemctl restart <unit>`.'],
      fr: ['`systemctl status <unité>` puis `journalctl -u <unité> -b --no-pager | tail -50` pour l’erreur réelle.', 'Vérifiez les chemins de `ExecStart`, le fichier d’environnement et les droits ; `systemd-analyze verify <unité>`.', 'Après correction : `systemctl reset-failed <unité> && systemctl restart <unité>`.'],
    },
    query: (e) => 'systemd ' + (e.msg.match(/[\w@.-]+\.service/)?.[0] ?? 'service') + ' failed',
  },
  {
    id: 'io-error', platform: 'linux', severity: 'high',
    test: txt(/I\/O error|EXT4-fs error|XFS .*(error|corrupt)|blk_update_request|Buffer I\/O error|medium error|critical medium error/i, true),
    title: { en: 'Storage I/O errors', fr: 'Erreurs d’E/S de stockage' },
    why: { en: 'The kernel could not read or write a block: failing disk, cable, controller, or file-system corruption.', fr: 'Le noyau n’a pas pu lire ou écrire un bloc : disque défaillant, câble, contrôleur ou corruption du système de fichiers.' },
    steps: {
      en: ['Back up now.', 'Check SMART: `sudo smartctl -a /dev/sdX` (reallocated / pending sectors).', 'Unmount and check the file system (`fsck`, `xfs_repair`).', 'Replace the disk if SMART counters grow.'],
      fr: ['Sauvegardez maintenant.', 'Vérifiez le SMART : `sudo smartctl -a /dev/sdX` (secteurs réalloués / en attente).', 'Démontez et vérifiez le système de fichiers (`fsck`, `xfs_repair`).', 'Remplacez le disque si les compteurs SMART augmentent.'],
    },
    query: () => 'linux kernel I/O error smartctl',
  },
  {
    id: 'kernel-hang', platform: 'linux', severity: 'medium',
    test: txt(/blocked for more than \d+ seconds|hung_task|soft lockup|hard lockup|rcu_sched self-detected stall/i, true),
    title: { en: 'Kernel hung tasks or lockups', fr: 'Tâches bloquées ou blocages du noyau' },
    why: { en: 'Tasks were stuck, usually waiting for slow or unresponsive storage (NFS, overloaded disk), sometimes a kernel or driver bug.', fr: 'Des tâches étaient bloquées, le plus souvent en attente d’un stockage lent ou muet (NFS, disque saturé), parfois un bogue de noyau ou de pilote.' },
    steps: {
      en: ['Check I/O pressure: `iostat -x 5`, `cat /proc/pressure/io`.', 'Check network storage mounts.', 'Update the kernel and storage/virtualization drivers.'],
      fr: ['Vérifiez la pression d’E/S : `iostat -x 5`, `cat /proc/pressure/io`.', 'Vérifiez les montages réseau.', 'Mettez à jour le noyau et les pilotes de stockage / virtualisation.'],
    },
    query: () => 'task blocked for more than 120 seconds hung_task',
  },
  {
    id: 'firewall-block', platform: 'network', severity: 'low',
    test: txt(/\[UFW BLOCK\]|iptables.*DROP|nft.*drop/i, true),
    title: { en: 'Firewall blocked traffic', fr: 'Trafic bloqué par le pare-feu' },
    why: { en: 'The firewall dropped packets. Unsolicited Internet traffic is normal background noise; it only matters if legitimate traffic is blocked.', fr: 'Le pare-feu a rejeté des paquets. Le trafic Internet non sollicité est un bruit de fond normal ; ce n’est un problème que si du trafic légitime est bloqué.' },
    steps: {
      en: ['Look at `DPT=` (destination port) and `SRC=`: if the port is one of your services, open it explicitly.', 'List rules: `sudo ufw status numbered`.', 'Lower the noise with `ufw logging low` if needed.'],
      fr: ['Regardez `DPT=` (port de destination) et `SRC=` : si le port est l’un de vos services, ouvrez-le explicitement.', 'Listez les règles : `sudo ufw status numbered`.', 'Réduisez le bruit avec `ufw logging low` si besoin.'],
    },
    query: () => 'UFW BLOCK log meaning',
  },
  {
    id: 'container-health', platform: 'linux', severity: 'medium',
    test: txt(/health check .*(failed|exceeded timeout)|is unhealthy|OCI runtime create failed|Back-off restarting failed container|CrashLoopBackOff|exited with code [1-9]/i, true),
    title: { en: 'Container unhealthy or restarting', fr: 'Conteneur en mauvaise santé ou qui redémarre' },
    why: { en: 'A container fails its health check or keeps exiting.', fr: 'Un conteneur échoue à son contrôle de santé ou s’arrête en boucle.' },
    steps: {
      en: ['Read its own logs: `docker logs --tail 100 <container>` (or `kubectl logs --previous`).', 'Inspect the health probe: `docker inspect --format "{{json .State.Health}}" <container>`.', 'Check memory limits (exit code 137 = killed), missing env vars and dependencies not ready.'],
      fr: ['Lisez ses propres journaux : `docker logs --tail 100 <conteneur>` (ou `kubectl logs --previous`).', 'Inspectez la sonde : `docker inspect --format "{{json .State.Health}}" <conteneur>`.', 'Vérifiez les limites mémoire (code 137 = tué), variables d’environnement manquantes et dépendances pas prêtes.'],
    },
    query: () => 'docker container unhealthy health check debug',
  },

  // ---------------- Réseau ----------------
  {
    id: 'conn-refused', platform: 'network', severity: 'high',
    test: txt(/connection refused|ECONNREFUSED|connexion refusée|actively refused|ECONNRESET|connection reset by peer/i),
    title: { en: 'Connection refused', fr: 'Connexion refusée' },
    why: { en: 'Nothing is listening on the target host and port (service down, wrong address/port), or a firewall rejects the connection.', fr: 'Rien n’écoute sur l’hôte et le port visés (service arrêté, mauvaise adresse ou mauvais port), ou un pare-feu rejette la connexion.' },
    steps: {
      en: ['Is the target running? `systemctl status <service>` / `docker ps`.', 'Is it listening where expected? `ss -ltn | grep <port>` on the target.', 'Test from the client: `nc -vz <host> <port>`.', 'In Docker, `localhost` is the container itself: use the service name of the other container.'],
      fr: ['La cible tourne-t-elle ? `systemctl status <service>` / `docker ps`.', 'Écoute-t-elle au bon endroit ? `ss -ltn | grep <port>` sur la cible.', 'Testez depuis le client : `nc -vz <hôte> <port>`.', 'Dans Docker, `localhost` désigne le conteneur lui-même : utilisez le nom de service de l’autre conteneur.'],
    },
    query: (e) => 'connection refused ' + (e.msg.match(/[\w.-]+:\d{2,5}/)?.[0]?.replace(/^[\d.]+:/, 'port ') ?? ''),
  },
  {
    id: 'timeout', platform: 'network', severity: 'medium',
    test: txt(/\btimed out\b|\btime-?out (expired|exceeded|reached|occurred|waiting|while|after|error)|(exceeded|request|connect(ion)?|read|write|gateway) time-?out|ETIMEDOUT|deadline exceeded|délai (dépassé|d['’]attente)/i),
    title: { en: 'Timeouts', fr: 'Délais dépassés' },
    why: { en: 'A call did not answer in time: slow or overloaded dependency, network loss, or a firewall silently dropping packets.', fr: 'Un appel n’a pas répondu à temps : dépendance lente ou surchargée, perte réseau, ou pare-feu qui jette les paquets sans répondre.' },
    steps: {
      en: ['Check whether the timeouts come in bursts (histogram) and what else happens then.', 'Measure the dependency directly (`curl -w "%{time_total}"`, database slow-query log).', 'Use retries with backoff and sensible timeouts rather than very long ones.'],
      fr: ['Regardez si les délais arrivent en rafales (histogramme) et ce qui se passe au même moment.', 'Mesurez la dépendance directement (`curl -w "%{time_total}"`, journal des requêtes lentes de la base).', 'Utilisez des nouvelles tentatives avec temporisation et des délais raisonnables plutôt que très longs.'],
    },
    query: () => 'troubleshoot request timeout upstream',
  },
  {
    id: 'dns', platform: 'network', severity: 'medium',
    test: txt(/ENOTFOUND|EAI_AGAIN|Name or service not known|Temporary failure in name resolution|could not resolve host|NXDOMAIN|getaddrinfo .*fail/i, true),
    title: { en: 'Name resolution failed (DNS)', fr: 'Échec de résolution de nom (DNS)' },
    why: { en: 'A host name could not be resolved: typo, missing record, or a DNS resolver that is unreachable.', fr: 'Un nom d’hôte n’a pas pu être résolu : faute de frappe, enregistrement manquant, ou résolveur DNS injoignable.' },
    steps: {
      en: ['Test: `dig <name>` or `getent hosts <name>`.', 'Check `/etc/resolv.conf` and `resolvectl status`.', 'In Docker, containers must share a network to resolve each other by name.'],
      fr: ['Testez : `dig <nom>` ou `getent hosts <nom>`.', 'Vérifiez `/etc/resolv.conf` et `resolvectl status`.', 'Dans Docker, les conteneurs doivent partager un réseau pour se résoudre par leur nom.'],
    },
    query: () => 'Temporary failure in name resolution fix',
  },
  {
    id: 'tls-cert', platform: 'network', severity: 'high',
    test: txt(/certificate (has )?expired|x509:|self[- ]signed certificate|unable to (get local issuer|verify)|SSL routines|SSL_do_handshake\(\) failed|handshake failure|CERT_HAS_EXPIRED|certificate verify failed/i, true),
    title: { en: 'TLS certificate problem', fr: 'Problème de certificat TLS' },
    why: { en: 'A TLS connection was rejected: expired or self-signed certificate, missing intermediate, wrong host name or a skewed clock.', fr: 'Une connexion TLS a été refusée : certificat expiré ou auto-signé, intermédiaire manquant, mauvais nom d’hôte ou horloge décalée.' },
    steps: {
      en: ['Inspect: `openssl s_client -connect <host>:443 -servername <host> </dev/null | openssl x509 -noout -dates -subject -issuer`.', 'Renew (`certbot renew`) and serve the full chain.', 'Check the client clock (`timedatectl`) and its CA bundle (`ca-certificates`).'],
      fr: ['Inspectez : `openssl s_client -connect <hôte>:443 -servername <hôte> </dev/null | openssl x509 -noout -dates -subject -issuer`.', 'Renouvelez (`certbot renew`) et servez la chaîne complète.', 'Vérifiez l’horloge du client (`timedatectl`) et son magasin de CA (`ca-certificates`).'],
    },
    query: (e) => (e.msg.match(/x509: [^,;]{0,60}|certificate [^,;]{0,40}/i)?.[0] ?? 'tls certificate error'),
  },

  // ---------------- Web ----------------
  {
    id: 'upstream', platform: 'web', severity: 'high',
    test: txt(/upstream (timed out|prematurely closed)|no live upstreams|connect\(\) failed .*upstream|upstream sent too big header|Bad Gateway|Gateway Time-?out/i, true),
    title: { en: 'Reverse proxy cannot reach the application', fr: 'Le proxy inverse n’atteint pas l’application' },
    why: { en: 'Nginx / Caddy / Traefik forwarded a request but the backend was down, too slow or closed the connection.', fr: 'Nginx / Caddy / Traefik a transmis une requête mais l’application était arrêtée, trop lente ou a fermé la connexion.' },
    steps: {
      en: ['Check the backend is up and listening on the address the proxy uses.', 'Look at the application logs at the same timestamps.', 'For slow endpoints, adjust `proxy_read_timeout` (nginx) only after understanding why they are slow.'],
      fr: ['Vérifiez que l’application tourne et écoute à l’adresse utilisée par le proxy.', 'Regardez les journaux de l’application aux mêmes horodatages.', 'Pour des routes lentes, ajustez `proxy_read_timeout` (nginx) seulement après avoir compris leur lenteur.'],
    },
    query: () => 'nginx upstream timed out 502 504 troubleshooting',
  },
  {
    id: 'http-5xx', platform: 'web', severity: 'high',
    test: (e) => httpStatus(e) >= 500,
    title: { en: 'HTTP server errors (5xx)', fr: 'Erreurs serveur HTTP (5xx)' },
    why: { en: '500: the application threw an error; 502: the backend is down or crashed; 503: overloaded or in maintenance; 504: the backend answered too slowly.', fr: '500 : l’application a levé une erreur ; 502 : le backend est arrêté ou a planté ; 503 : surcharge ou maintenance ; 504 : le backend a répondu trop lentement.' },
    steps: {
      en: ['Filter the same period in the application logs to find the exception.', 'Check whether one path concentrates the errors (search the path).', 'Check backend health and resources (CPU, memory, connection pool).'],
      fr: ['Filtrez la même période dans les journaux de l’application pour trouver l’exception.', 'Regardez si un chemin concentre les erreurs (recherchez le chemin).', 'Vérifiez la santé et les ressources du backend (CPU, mémoire, pool de connexions).'],
    },
    query: (e) => 'HTTP ' + httpStatus(e) + ' error troubleshooting',
  },
  {
    id: 'http-scan', platform: 'web', severity: 'low',
    test: (e) => { const st = httpStatus(e); return st >= 400 && st < 500 && /wp-login|wp-admin|xmlrpc\.php|\/\.env|phpmyadmin|\/admin\b|\/\.git\/|cgi-bin|boaform|\/actuator|phpunit|\/\.aws\/|\/config\.(php|json|yml)/i.test(e.msg); },
    title: { en: 'Bots probing for vulnerable paths', fr: 'Robots à la recherche de failles' },
    why: { en: 'Automated scanners request well-known paths (WordPress, .env, phpMyAdmin…). It is background noise as long as these paths do not exist on your site.', fr: 'Des scanners automatiques demandent des chemins connus (WordPress, .env, phpMyAdmin…). C’est du bruit de fond tant que ces chemins n’existent pas sur votre site.' },
    steps: {
      en: ['Make sure none of these requests got a 200 (search the path and look at the status).', 'Never serve `.env` or `.git` from the web root.', 'Optionally ban scanners with fail2ban / CrowdSec or a WAF.'],
      fr: ['Vérifiez qu’aucune de ces requêtes n’a obtenu un 200 (recherchez le chemin et regardez le statut).', 'Ne servez jamais `.env` ni `.git` depuis la racine web.', 'Éventuellement, bannissez les scanners avec fail2ban / CrowdSec ou un WAF.'],
    },
    query: () => 'block vulnerability scanners nginx fail2ban',
  },
  {
    id: 'http-429', platform: 'web', severity: 'low',
    test: (e) => httpStatus(e) === 429 || txt(/rate limit(ed)?|too many requests/i)(e, e.msg),
    title: { en: 'Rate limiting', fr: 'Limitation de débit' },
    why: { en: 'Clients were throttled for sending too many requests.', fr: 'Des clients ont été bridés pour avoir envoyé trop de requêtes.' },
    steps: {
      en: ['Identify the clients (source / IP) hitting the limit.', 'Legitimate client: add caching or backoff; abusive one: keep or tighten the limit.'],
      fr: ['Identifiez les clients (source / IP) qui atteignent la limite.', 'Client légitime : ajoutez du cache ou une temporisation ; client abusif : gardez ou durcissez la limite.'],
    },
    query: () => 'HTTP 429 too many requests',
  },

  // ---------------- Applications ----------------
  {
    id: 'java-oom', platform: 'app', severity: 'high',
    test: txt(/OutOfMemoryError|Java heap space|GC overhead limit exceeded|Metaspace|JavaScript heap out of memory|MemoryError/i, true),
    title: { en: 'Application out of memory', fr: 'Application à court de mémoire' },
    why: { en: 'The runtime heap is full: a memory leak, an unbounded cache or a heap that is too small for the workload.', fr: 'Le tas du runtime est plein : fuite mémoire, cache sans limite ou tas trop petit pour la charge.' },
    steps: {
      en: ['Java: `-XX:+HeapDumpOnOutOfMemoryError` and analyse the dump (Eclipse MAT); raise `-Xmx` only if usage is legitimate.', 'Node: `--max-old-space-size` and a heap snapshot.', 'Check memory growth over time to tell a leak from a peak.'],
      fr: ['Java : `-XX:+HeapDumpOnOutOfMemoryError` puis analysez le dump (Eclipse MAT) ; augmentez `-Xmx` seulement si l’usage est légitime.', 'Node : `--max-old-space-size` et un instantané du tas.', 'Suivez la mémoire dans le temps pour distinguer une fuite d’un pic.'],
    },
    query: (e) => (e.msg.match(/OutOfMemoryError: [\w ]+|JavaScript heap out of memory|MemoryError/)?.[0] ?? 'OutOfMemoryError'),
  },
  {
    id: 'null-ref', platform: 'app', severity: 'medium',
    test: txt(/NullPointerException|NullReferenceException|Cannot read propert(y|ies) of (undefined|null)|'NoneType' object has no attribute|undefined is not a function|nil pointer dereference/i, true),
    title: { en: 'Null / undefined reference in the code', fr: 'Référence nulle / indéfinie dans le code' },
    why: { en: 'The code used a value that was null or undefined: usually a bug, or unexpected input/data.', fr: 'Le code a utilisé une valeur nulle ou indéfinie : généralement un bogue, ou une donnée inattendue.' },
    steps: {
      en: ['Open the stack trace and find the first frame in your own code.', 'Check which input produced it (request, record, config value).', 'Add validation / null checks and a test reproducing the case.'],
      fr: ['Ouvrez la trace de pile et trouvez la première ligne qui appartient à votre code.', 'Identifiez l’entrée en cause (requête, enregistrement, valeur de configuration).', 'Ajoutez une validation / des tests de nullité et un test qui reproduit le cas.'],
    },
    query: (e) => (e.msg.match(/(NullPointerException|NullReferenceException|Cannot read propert(y|ies) of (undefined|null)[^,]{0,30}|'NoneType' object has no attribute '\w+')/)?.[0] ?? 'null reference exception'),
  },
  {
    id: 'python', platform: 'app', severity: 'medium',
    test: txt(/Traceback \(most recent call last\)|ModuleNotFoundError|ImportError: /, true),
    title: { en: 'Python exception', fr: 'Exception Python' },
    why: { en: 'Python raised an exception; the last line of the traceback names it.', fr: 'Python a levé une exception ; la dernière ligne de la trace la nomme.' },
    steps: {
      en: ['Read the last line of the traceback (exception type and message).', '`ModuleNotFoundError`: install the package in the environment actually used (`which python`, venv).', 'Find the deepest frame in your own code.'],
      fr: ['Lisez la dernière ligne de la trace (type et message de l’exception).', '`ModuleNotFoundError` : installez le paquet dans l’environnement réellement utilisé (`which python`, venv).', 'Repérez la ligne la plus profonde appartenant à votre code.'],
    },
    query: (e) => ([...e.extra].reverse().find((l) => /^\w+(Error|Exception)/.test(l.trim())) ?? e.msg).slice(0, 100),
  },
  {
    id: 'unhandled', platform: 'app', severity: 'medium',
    test: txt(/UnhandledPromiseRejection|unhandled rejection|uncaughtException|panic: /i, true),
    title: { en: 'Unhandled error crashed the process', fr: 'Erreur non gérée qui fait tomber le processus' },
    why: { en: 'An error was not caught and terminated (or will terminate) the process.', fr: 'Une erreur n’a pas été interceptée et a arrêté (ou arrêtera) le processus.' },
    steps: {
      en: ['Read the underlying error and its stack trace.', 'Add error handling at that call site; make sure the process restarts (systemd / Docker restart policy).'],
      fr: ['Lisez l’erreur sous-jacente et sa trace.', 'Ajoutez une gestion d’erreur à cet endroit ; assurez-vous que le processus redémarre (systemd / politique de redémarrage Docker).'],
    },
    query: (e) => e.msg.slice(0, 100),
  },

  // ---------------- Bases de données ----------------
  {
    id: 'db-conn', platform: 'db', severity: 'high',
    test: txt(/(postgres|postgresql|mysql|mariadb|mongo|redis|sql ?server)[^\n]{0,60}(refused|timeout|timed out|unavailable|could not connect|connection)|too many connections|remaining connection slots are reserved|connection pool .*exhausted|Cannot acquire connection/i),
    title: { en: 'Database connection problems', fr: 'Problèmes de connexion à la base de données' },
    why: { en: 'The application could not get a database connection: the database is down or unreachable, or all connections are in use.', fr: 'L’application n’a pas obtenu de connexion à la base : base arrêtée ou injoignable, ou toutes les connexions sont occupées.' },
    steps: {
      en: ['Is the database up and reachable? `pg_isready -h <host>` / `mysqladmin ping`.', 'Compare active connections with the limit (`SELECT count(*) FROM pg_stat_activity;`, `SHOW STATUS LIKE "Threads_connected";`).', 'Size the application pool below `max_connections`; look for connections that are never released.'],
      fr: ['La base tourne-t-elle et est-elle joignable ? `pg_isready -h <hôte>` / `mysqladmin ping`.', 'Comparez les connexions actives à la limite (`SELECT count(*) FROM pg_stat_activity;`, `SHOW STATUS LIKE "Threads_connected";`).', 'Dimensionnez le pool de l’application sous `max_connections` ; cherchez des connexions jamais libérées.'],
    },
    query: (e) => (e.msg.match(/too many connections|remaining connection slots are reserved|connection pool[^,]{0,30}/i)?.[0] ?? 'database connection refused pool'),
  },
  {
    id: 'db-auth', platform: 'db', severity: 'medium',
    test: txt(/password authentication failed|Access denied for user|no pg_hba\.conf entry|Login failed for user|authentication failed for user/i, true),
    title: { en: 'Database authentication failed', fr: 'Échec d’authentification à la base' },
    why: { en: 'Wrong credentials, or the database does not allow this user from this host.', fr: 'Identifiants erronés, ou la base n’autorise pas cet utilisateur depuis cet hôte.' },
    steps: {
      en: ['Check the credentials actually loaded by the app (env vars, secrets).', 'PostgreSQL: check `pg_hba.conf` for the client address; MySQL: `user@host` grants.'],
      fr: ['Vérifiez les identifiants réellement chargés par l’application (variables d’environnement, secrets).', 'PostgreSQL : vérifiez `pg_hba.conf` pour l’adresse du client ; MySQL : les droits `utilisateur@hôte`.'],
    },
    query: (e) => (e.msg.match(/password authentication failed|Access denied for user|no pg_hba\.conf entry|Login failed for user/i)?.[0] ?? 'database authentication failed'),
  },
  {
    id: 'db-deadlock', platform: 'db', severity: 'medium',
    test: txt(/deadlock|lock wait timeout|could not serialize access|serialization failure/i, true),
    title: { en: 'Deadlocks or lock timeouts', fr: 'Interblocages ou attentes de verrou' },
    why: { en: 'Concurrent transactions waited on each other; the database aborted one of them.', fr: 'Des transactions concurrentes se sont attendues mutuellement ; la base en a annulé une.' },
    steps: {
      en: ['Retry the aborted transaction in the application.', 'Access tables/rows in a consistent order and keep transactions short.', 'Add indexes so updates lock fewer rows; inspect `SHOW ENGINE INNODB STATUS` or PostgreSQL logs.'],
      fr: ['Rejouez la transaction annulée côté application.', 'Accédez aux tables/lignes dans un ordre constant et gardez les transactions courtes.', 'Ajoutez des index pour verrouiller moins de lignes ; consultez `SHOW ENGINE INNODB STATUS` ou les journaux PostgreSQL.'],
    },
    query: () => 'database deadlock detected how to fix',
  },
  // ---------------- Conteneurs et Kubernetes ----------------
  {
    id: 'k8s-image', platform: 'linux', severity: 'high',
    test: txt(/ImagePullBackOff|ErrImagePull|pull access denied|manifest (for .* )?(unknown|not found)|repository does not exist|Failed to pull image/i, true),
    title: { en: 'Container image cannot be pulled', fr: 'Image de conteneur impossible à télécharger' },
    why: { en: 'The runtime could not download the image: wrong name or tag, private registry without credentials, or registry unreachable.', fr: 'Le moteur n’a pas pu télécharger l’image : nom ou tag erroné, registre privé sans identifiants, ou registre injoignable.' },
    steps: {
      en: ['Check the exact image name and tag: `kubectl describe pod <pod>` (Events) or `docker pull <image>`.', 'Private registry: create and reference an `imagePullSecret` (or `docker login`).', 'Check the node can reach the registry (DNS, proxy, rate limits on Docker Hub).'],
      fr: ['Vérifiez le nom et le tag exacts de l’image : `kubectl describe pod <pod>` (Events) ou `docker pull <image>`.', 'Registre privé : créez et référencez un `imagePullSecret` (ou `docker login`).', 'Vérifiez que le nœud joint le registre (DNS, proxy, limites de débit de Docker Hub).'],
    },
    query: () => 'ImagePullBackOff ErrImagePull troubleshooting',
  },
  {
    id: 'k8s-scheduling', platform: 'linux', severity: 'high',
    test: txt(/FailedScheduling|\d+\/\d+ nodes are available|Insufficient (cpu|memory)|didn't match Pod's node affinity|had untolerated taint/i, true),
    title: { en: 'Pod cannot be scheduled', fr: 'Pod impossible à planifier' },
    why: { en: 'No node satisfies the pod: not enough CPU or memory requested, or affinity, taints or volume constraints exclude every node.', fr: 'Aucun nœud ne convient au pod : CPU ou mémoire demandés insuffisants, ou des affinités, taints ou contraintes de volume excluent tous les nœuds.' },
    steps: {
      en: ['Read the reason: `kubectl describe pod <pod>` (it lists why each node was rejected).', 'Compare requests with free capacity: `kubectl describe nodes | grep -A5 "Allocated resources"`.', 'Lower the requests, add nodes, or fix the node selector / tolerations.'],
      fr: ['Lisez la raison : `kubectl describe pod <pod>` (il liste pourquoi chaque nœud est rejeté).', 'Comparez les demandes à la capacité libre : `kubectl describe nodes | grep -A5 "Allocated resources"`.', 'Réduisez les demandes, ajoutez des nœuds, ou corrigez le sélecteur de nœud / les tolérances.'],
    },
    query: () => 'kubernetes FailedScheduling nodes are available',
  },
  {
    id: 'k8s-evicted', platform: 'linux', severity: 'medium',
    test: txt(/\bEvicted\b|The node was low on resource|DiskPressure|MemoryPressure|ephemeral-storage/i, true),
    title: { en: 'Pods evicted (node under pressure)', fr: 'Pods évincés (nœud sous pression)' },
    why: { en: 'The kubelet evicted pods because the node ran low on memory or disk (images, logs, emptyDir volumes).', fr: 'Le kubelet a évincé des pods car le nœud manquait de mémoire ou de disque (images, journaux, volumes emptyDir).' },
    steps: {
      en: ['See which resource: `kubectl describe node <node>` (Conditions).', 'Disk: clean unused images (`crictl rmi --prune`) and cap logs and `ephemeral-storage`.', 'Memory: set realistic requests and limits so the scheduler spreads pods.'],
      fr: ['Identifiez la ressource : `kubectl describe node <nœud>` (Conditions).', 'Disque : supprimez les images inutilisées (`crictl rmi --prune`) et bornez les journaux et `ephemeral-storage`.', 'Mémoire : définissez des demandes et limites réalistes pour que le planificateur répartisse les pods.'],
    },
    query: () => 'kubernetes pod evicted node low on resource',
  },
  {
    id: 'k8s-probe', platform: 'linux', severity: 'medium',
    test: txt(/(Liveness|Readiness|Startup) probe failed/i, true),
    title: { en: 'Health probe failing', fr: 'Sonde de santé en échec' },
    why: { en: 'The kubelet could not get a healthy answer from the container: the app is slow to start, overloaded, or the probe points to the wrong port or path.', fr: 'Le kubelet n’a pas obtenu de réponse saine du conteneur : application lente à démarrer, surchargée, ou sonde pointant sur le mauvais port ou chemin.' },
    steps: {
      en: ['Check the probe definition (port, path, timeout) against what the app really serves.', 'Slow start: use a `startupProbe` or raise `initialDelaySeconds`.', 'Look at the application logs at the same time for the real cause.'],
      fr: ['Comparez la définition de la sonde (port, chemin, délai) à ce que l’application sert réellement.', 'Démarrage lent : utilisez une `startupProbe` ou augmentez `initialDelaySeconds`.', 'Regardez les journaux de l’application au même moment pour la vraie cause.'],
    },
    query: () => 'kubernetes liveness readiness probe failed',
  },
  {
    id: 'docker-daemon', platform: 'linux', severity: 'medium',
    test: txt(/Cannot connect to the Docker daemon|driver failed programming external connectivity|network \S+ not found|No such container|error creating overlay mount|failed to create shim/i, true),
    title: { en: 'Docker engine error', fr: 'Erreur du moteur Docker' },
    why: { en: 'The Docker daemon is not reachable, or it could not set up the network or storage of a container.', fr: 'Le démon Docker est injoignable, ou il n’a pas pu préparer le réseau ou le stockage d’un conteneur.' },
    steps: {
      en: ['Is the daemon running? `systemctl status docker` and `journalctl -u docker -n 50`.', 'Network errors after a firewall change: restart Docker so it recreates its iptables rules.', 'Storage errors: check free space in `/var/lib/docker` and `docker system df`.'],
      fr: ['Le démon tourne-t-il ? `systemctl status docker` et `journalctl -u docker -n 50`.', 'Erreurs réseau après un changement de pare-feu : redémarrez Docker pour qu’il recrée ses règles iptables.', 'Erreurs de stockage : vérifiez l’espace libre de `/var/lib/docker` et `docker system df`.'],
    },
    query: (e) => 'docker ' + e.msg.replace(/[0-9a-f]{12,}/g, '').slice(0, 80),
  },

  // ---------------- Serveurs web ----------------
  {
    id: 'nginx-limits', platform: 'web', severity: 'medium',
    test: txt(/worker_connections are not enough|client intended to send too large body|too many open files.*nginx|could not build .*_hash|upstream sent too big header|an upstream response is buffered to a temporary file/i, true),
    title: { en: 'Nginx limit reached', fr: 'Limite Nginx atteinte' },
    why: { en: 'A request hit a configured limit: number of connections, upload size, or header and buffer sizes.', fr: 'Une requête a atteint une limite configurée : nombre de connexions, taille d’envoi, ou taille des en-têtes et tampons.' },
    steps: {
      en: ['Uploads refused: raise `client_max_body_size`.', 'Connections: raise `worker_connections` and `worker_rlimit_nofile`.', 'Big headers from the backend: raise `proxy_buffer_size` / `proxy_buffers`.', 'Test and reload: `nginx -t && systemctl reload nginx`.'],
      fr: ['Envois refusés : augmentez `client_max_body_size`.', 'Connexions : augmentez `worker_connections` et `worker_rlimit_nofile`.', 'Gros en-têtes venant du backend : augmentez `proxy_buffer_size` / `proxy_buffers`.', 'Testez et rechargez : `nginx -t && systemctl reload nginx`.'],
    },
    query: (e) => 'nginx ' + (e.msg.match(/worker_connections are not enough|client intended to send too large body|upstream sent too big header|could not build \w+/i)?.[0] ?? 'limit'),
  },
  {
    id: 'win-iis', platform: 'web', severity: 'high',
    test: (e, t) => win(/^(Microsoft-Windows-)?WAS$/i, ['5002', '5009', '5010', '5011', '5057', '5059'])(e) || txt(/Application pool '.*' is being automatically disabled|worker process .* serving application pool .* (terminated unexpectedly|failed to respond)/i, true)(e, t),
    title: { en: 'IIS application pool failing', fr: 'Pool d’applications IIS en échec' },
    why: { en: 'The worker process of an application pool crashed or stopped answering. After several failures in a short time, IIS disables the pool and the site returns 503.', fr: 'Le processus de travail d’un pool d’applications a planté ou ne répond plus. Après plusieurs échecs rapprochés, IIS désactive le pool et le site renvoie 503.' },
    steps: {
      en: ['Find the crash in the Application log at the same time (events 1000, 1026).', 'Check the pool identity and its password, and the rights on the site folder.', 'Restart the pool: `Restart-WebAppPool "<pool>"`; review Rapid-Fail Protection settings.', 'Check that the .NET / hosting bundle version the app needs is installed.'],
      fr: ['Cherchez le plantage dans le journal Application au même moment (événements 1000, 1026).', 'Vérifiez l’identité du pool et son mot de passe, ainsi que les droits sur le dossier du site.', 'Redémarrez le pool : `Restart-WebAppPool "<pool>"` ; revoyez la protection contre les échecs rapides.', 'Vérifiez que la version de .NET / du bundle d’hébergement requise est installée.'],
    },
    query: (e) => 'IIS WAS event ' + (e.win?.id ?? '5002') + ' application pool disabled',
  },

  // ---------------- Active Directory ----------------
  {
    id: 'win-gpo', platform: 'windows', severity: 'medium',
    test: win(/grouppolicy/i, ['1058', '1030', '1006', '1055', '1053']),
    title: { en: 'Group Policy processing failed', fr: 'Échec du traitement des stratégies de groupe' },
    why: { en: 'The computer could not read or apply Group Policy: SYSVOL unreachable, DNS or domain controller issue, or a broken secure channel.', fr: 'L’ordinateur n’a pas pu lire ou appliquer les stratégies de groupe : SYSVOL injoignable, problème de DNS ou de contrôleur de domaine, ou canal sécurisé rompu.' },
    steps: {
      en: ['Run `gpupdate /force` then `gpresult /h report.html` to see the failing step.', 'Check access to `\\\\<domain>\\SYSVOL` and DNS (`nltest /dsgetdc:<domain>`).', 'Test the secure channel: `Test-ComputerSecureChannel -Verbose` (repair with `-Repair`).'],
      fr: ['Lancez `gpupdate /force` puis `gpresult /h rapport.html` pour voir l’étape en échec.', 'Vérifiez l’accès à `\\\\<domaine>\\SYSVOL` et le DNS (`nltest /dsgetdc:<domaine>`).', 'Testez le canal sécurisé : `Test-ComputerSecureChannel -Verbose` (réparation avec `-Repair`).'],
    },
    query: winQuery,
  },
  {
    id: 'win-ad-replication', platform: 'windows', severity: 'high',
    test: win(/NTDS (Replication|KCC)|ActiveDirectory_DomainService|DFSR|^NETLOGON$/i, ['1311', '1864', '1865', '2042', '2087', '2088', '5805', '5723', '5722', '4012', '2213']),
    title: { en: 'Active Directory replication or trust problem', fr: 'Problème de réplication ou d’approbation Active Directory' },
    why: { en: 'Domain controllers cannot replicate, or a machine account failed to authenticate to the domain. Left alone, directory data and SYSVOL drift apart.', fr: 'Les contrôleurs de domaine n’arrivent pas à répliquer, ou un compte d’ordinateur n’a pas pu s’authentifier auprès du domaine. Sans correction, l’annuaire et SYSVOL divergent.' },
    steps: {
      en: ['Overview: `repadmin /replsummary` and `repadmin /showrepl`.', 'Health check: `dcdiag /v /c /e`.', 'Check DNS between the controllers and time synchronization (`w32tm /monitor`).', 'Event 5805/5723: reset the machine account or rejoin the computer to the domain.'],
      fr: ['Vue d’ensemble : `repadmin /replsummary` et `repadmin /showrepl`.', 'Contrôle de santé : `dcdiag /v /c /e`.', 'Vérifiez le DNS entre les contrôleurs et la synchronisation de l’heure (`w32tm /monitor`).', 'Événement 5805/5723 : réinitialisez le compte d’ordinateur ou rejoignez de nouveau le domaine.'],
    },
    query: winQuery,
  },

  // ---------------- Moteurs de bases de données ----------------
  {
    id: 'pg-storage', platform: 'db', severity: 'high',
    test: txt(/database system was (not properly shut down|interrupted)|could not (extend|write to|fsync) file|invalid page in block|PANIC:|checkpoints are occurring too frequently|out of shared memory/i, true),
    title: { en: 'PostgreSQL storage or recovery problem', fr: 'Problème de stockage ou de reprise PostgreSQL' },
    why: { en: 'PostgreSQL restarted after a crash, could not write its files, or is checkpointing too often for its configuration.', fr: 'PostgreSQL a redémarré après un plantage, n’a pas pu écrire ses fichiers, ou fait des points de contrôle trop fréquents pour sa configuration.' },
    steps: {
      en: ['Crash recovery is automatic: find why it stopped (OOM killer, power loss) in the system log.', 'Write errors: check free space and the disk itself (`df -h`, `dmesg`).', 'Frequent checkpoints: raise `max_wal_size`.', '“invalid page”: stop writing, back up the data directory, then investigate corruption.'],
      fr: ['La reprise après plantage est automatique : cherchez pourquoi il s’est arrêté (OOM killer, coupure) dans le journal système.', 'Erreurs d’écriture : vérifiez l’espace libre et le disque (`df -h`, `dmesg`).', 'Points de contrôle fréquents : augmentez `max_wal_size`.', '« invalid page » : arrêtez les écritures, sauvegardez le répertoire de données, puis examinez la corruption.'],
    },
    query: (e) => 'postgresql ' + (e.msg.match(/database system was [\w ]+|could not \w+ file|invalid page in block|checkpoints are occurring too frequently|out of shared memory/i)?.[0] ?? 'PANIC'),
  },
  {
    id: 'mysql-storage', platform: 'db', severity: 'high',
    test: txt(/Table '.*' is marked as crashed|InnoDB: .*(corrupt|Unable to lock|Cannot allocate memory|page_cleaner)|Got error \d+ from storage engine|Operating system error number|The table '.*' is full/i, true),
    title: { en: 'MySQL / MariaDB storage engine error', fr: 'Erreur du moteur de stockage MySQL / MariaDB' },
    why: { en: 'The storage engine reported a crashed table, corruption, a full disk or a failed memory allocation.', fr: 'Le moteur de stockage signale une table endommagée, une corruption, un disque plein ou un échec d’allocation mémoire.' },
    steps: {
      en: ['Check disk space and memory first (`df -h`, `free -h`).', 'Crashed MyISAM table: `mysqlcheck --repair <db> <table>`.', 'InnoDB corruption: back up, then use `innodb_force_recovery` only to dump the data.', 'Read the lines around the error: MySQL prints the OS error number and its meaning.'],
      fr: ['Vérifiez d’abord l’espace disque et la mémoire (`df -h`, `free -h`).', 'Table MyISAM endommagée : `mysqlcheck --repair <base> <table>`.', 'Corruption InnoDB : sauvegardez, puis n’utilisez `innodb_force_recovery` que pour exporter les données.', 'Lisez les lignes autour de l’erreur : MySQL y donne le numéro d’erreur système et sa signification.'],
    },
    query: (e) => 'mysql ' + (e.msg.match(/is marked as crashed|Got error \d+ from storage engine|Operating system error number \d+|InnoDB: [^.]{0,60}/i)?.[0] ?? 'storage engine error'),
  },
  {
    id: 'redis', platform: 'db', severity: 'high',
    test: txt(/MISCONF Redis is configured to save RDB|OOM command not allowed when used memory|Can't save in background: fork|LOADING Redis is loading|Background saving error/i, true),
    title: { en: 'Redis cannot write or is out of memory', fr: 'Redis ne peut pas écrire ou manque de mémoire' },
    why: { en: 'Redis refuses writes because its last snapshot failed (disk or fork problem), or because it reached `maxmemory`.', fr: 'Redis refuse les écritures car son dernier instantané a échoué (disque ou fork), ou parce qu’il a atteint `maxmemory`.' },
    steps: {
      en: ['Check `redis-cli info persistence` and `info memory`.', 'Snapshot failures: free disk space; on Linux set `vm.overcommit_memory = 1`.', 'Memory: raise `maxmemory` or set an eviction policy (`maxmemory-policy allkeys-lru`) for a cache.'],
      fr: ['Consultez `redis-cli info persistence` et `info memory`.', 'Échecs d’instantané : libérez de l’espace disque ; sous Linux, réglez `vm.overcommit_memory = 1`.', 'Mémoire : augmentez `maxmemory` ou définissez une politique d’éviction (`maxmemory-policy allkeys-lru`) pour un cache.'],
    },
    query: (e) => 'redis ' + (e.msg.match(/MISCONF|OOM command not allowed|Can't save in background: fork|Background saving error/i)?.[0] ?? 'error'),
  },
  {
    id: 'mongo', platform: 'db', severity: 'medium',
    test: txt(/WiredTiger (error|.*panic)|NotWritablePrimary|not primary and secondaryOk=false|ReplicaSetNoPrimary|MongoServerSelectionError|Too many open cursors/i, true),
    title: { en: 'MongoDB cluster or storage error', fr: 'Erreur de cluster ou de stockage MongoDB' },
    why: { en: 'The driver found no writable primary (election in progress, network partition), or the WiredTiger storage engine reported an error.', fr: 'Le pilote ne trouve pas de primaire accessible en écriture (élection en cours, coupure réseau), ou le moteur WiredTiger signale une erreur.' },
    steps: {
      en: ['Replica set state: `rs.status()` in `mongosh`.', 'Check connectivity between members and from the application to every member.', 'WiredTiger errors: check disk space and the mongod log just before the error.'],
      fr: ['État du replica set : `rs.status()` dans `mongosh`.', 'Vérifiez la connectivité entre les membres et de l’application vers chaque membre.', 'Erreurs WiredTiger : vérifiez l’espace disque et le journal mongod juste avant l’erreur.'],
    },
    query: (e) => 'mongodb ' + (e.msg.match(/NotWritablePrimary|ReplicaSetNoPrimary|MongoServerSelectionError|WiredTiger [\w ]{0,30}/i)?.[0] ?? 'error'),
  },

  // ---------------- Android ----------------
  {
    id: 'android-crash', platform: 'app', severity: 'high',
    test: txt(/FATAL EXCEPTION|ANR in |Fatal signal \d+|has died: |java\.lang\.RuntimeException: Unable to start activity/i, true),
    title: { en: 'Android app crash or ANR', fr: 'Plantage ou ANR d’une application Android' },
    why: { en: 'An app threw an uncaught exception, crashed in native code, or blocked its main thread for too long (ANR).', fr: 'Une application a levé une exception non interceptée, a planté en code natif, ou a bloqué son fil principal trop longtemps (ANR).' },
    steps: {
      en: ['Read the stack trace right after “FATAL EXCEPTION”: the first line in your package is the culprit.', 'ANR: pull `/data/anr/traces.txt` (or the bug report) to see what the main thread was doing.', 'Native crash (“Fatal signal”): symbolicate the tombstone with `ndk-stack`.'],
      fr: ['Lisez la trace juste après « FATAL EXCEPTION » : la première ligne de votre package est la fautive.', 'ANR : récupérez `/data/anr/traces.txt` (ou le rapport de bogue) pour voir ce que faisait le fil principal.', 'Plantage natif (« Fatal signal ») : symbolisez la tombstone avec `ndk-stack`.'],
    },
    query: (e) => 'android ' + e.msg.slice(0, 80),
  },
];

function httpStatus(e: LogEntry): number {
  if (e.format !== 'access' && !(e.format === 'json' && e.fields && 'status' in e.fields)) {
    const m = e.msg.match(/→ (\d{3})\b/);
    return m ? +m[1] : 0;
  }
  const f = e.fields || {};
  const st = f.status ?? f['sc-status'];
  return typeof st === 'number' ? st : Number(st) || 0;
}

const textOf = (e: LogEntry) => e.msg + '\n' + (e.full || '') + (e.extra.length ? '\n' + e.extra.slice(0, 4).join('\n') : '');

/** Règles génériques testées en dernier, pour laisser passer d'abord les plus précises. */
const GENERIC = new Set(['conn-refused', 'timeout', 'permission', 'container-health']);
const ORDERED = [...RULES.filter((r) => !GENERIC.has(r.id)), ...RULES.filter((r) => GENERIC.has(r.id))];

const BY_ID = new Map(RULES.map((r) => [r.id, r]));
/** Identifiants de toutes les règles intégrées (tests). */
export const RULE_IDS: readonly string[] = RULES.map((r) => r.id);
export const ruleById = (id: string): Rule | undefined => BY_ID.get(id) ?? custom.find((r) => r.id === id);

// ---------- Règles personnelles ----------

/** Règle définie par l'utilisateur : un texte, un ID d'événement Windows, ou les deux. */
export interface CustomRuleDef {
  id: string;
  title: string;
  /** Texte recherché dans la ligne, sans tenir compte de la casse (ou expression régulière). */
  pattern: string;
  regex: boolean;
  /** ID d'événement Windows ; vide si la règle ne porte que sur le texte. */
  eventId: string;
  severity: Severity;
  why: string;
  steps: string[];
}

let customDefs: CustomRuleDef[] = [];
let custom: Rule[] = [];
let cache = new WeakMap<LogEntry, Rule[]>();

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Valide une règle venue du stockage ou d'un fichier importé ; null si elle est inutilisable. */
export function sanitizeRule(x: unknown): CustomRuleDef | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const title = str(o.title, 120).trim();
  const pattern = str(o.pattern, 400);
  const eventId = str(o.eventId, 10).trim();
  const regex = o.regex === true;
  if (!title || (!pattern.trim() && !eventId) || (eventId && !/^\d+$/.test(eventId))) return null;
  if (regex) { try { new RegExp(pattern); } catch { return null; } }
  const severity: Severity = o.severity === 'high' || o.severity === 'low' ? o.severity : 'medium';
  const steps = Array.isArray(o.steps) ? o.steps.map((s) => str(s, 400).trim()).filter(Boolean).slice(0, 12) : [];
  const id = /^custom-[\w-]{1,80}$/.test(str(o.id, 90)) ? str(o.id, 90) : customRuleId(title);
  return { id, title, pattern, regex, eventId, severity, why: str(o.why, 1200).trim(), steps };
}

/** Identifiant stable d'une règle personnelle, d'après son titre. */
export function customRuleId(title: string): string {
  const slug = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return 'custom-' + (slug || 'rule');
}

function toRule(d: CustomRuleDef): Rule {
  const re = d.pattern.trim() ? new RegExp(d.regex ? d.pattern : d.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  return {
    id: d.id, platform: 'custom', severity: d.severity,
    title: { en: d.title, fr: d.title }, why: { en: d.why, fr: d.why }, steps: { en: d.steps, fr: d.steps },
    query: (e) => (e.win ? winQuery(e) : searchableMessage(e)),
    // Une règle personnelle vaut pour tous les niveaux : c'est l'utilisateur qui décide de ce qui compte
    test: (e, t) => (!d.eventId || e.win?.id === d.eventId) && (!re || re.test(t) || re.test(e.raw)),
  };
}

/**
 * Remplace les règles personnelles (testées avant les règles intégrées). Les diagnostics déjà calculés
 * sont oubliés. À appeler aussi dans le worker de chargement, qui a sa propre copie du module.
 */
export function setCustomRules(defs: CustomRuleDef[]): void {
  customDefs = defs.map(sanitizeRule).filter((d): d is CustomRuleDef => d !== null);
  custom = customDefs.map(toRule);
  cache = new WeakMap();
}
export const getCustomRules = (): CustomRuleDef[] => customDefs;

/** Règles qui correspondent à une entrée (au plus 2, les plus spécifiques d'abord). */
export function diagnose(e: LogEntry): Rule[] {
  let r = cache.get(e);
  if (!r) {
    const t = textOf(e);
    r = [];
    for (const rule of custom) {
      if (rule.test(e, t)) { r.push(rule); if (r.length >= 2) break; }
    }
    if (r.length < 2) {
      for (const rule of ORDERED) {
        if (rule.test(e, t)) { r.push(rule); if (r.length >= 2) break; }
      }
    }
    cache.set(e, r);
  }
  return r;
}

export interface Issue { rule: Rule; count: number; first: number | null; last: number | null; ids: Set<number>; sample: LogEntry }

/** Problèmes détectés dans tout le fichier, triés par gravité puis par nombre d'occurrences. */
export function diagnoseAll(entries: LogEntry[]): Issue[] {
  const map = new Map<string, Issue>();
  for (const e of entries) {
    if (e.lv === 'debug' || e.lv === 'trace') continue;
    for (const rule of diagnose(e)) {
      let is = map.get(rule.id);
      if (!is) { is = { rule, count: 0, first: null, last: null, ids: new Set(), sample: e }; map.set(rule.id, is); }
      is.count++;
      is.ids.add(e.id);
      if (e.time !== null) {
        if (is.first === null || e.time < is.first) is.first = e.time;
        if (is.last === null || e.time > is.last) is.last = e.time;
      }
    }
  }
  const sev: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  return [...map.values()].sort((a, b) => sev[a.rule.severity] - sev[b.rule.severity] || b.count - a.count);
}

/** Message nettoyé pour une recherche web : sans adresses, identifiants, nombres longs ni chemins utilisateur. */
export function searchableMessage(e: LogEntry): string {
  return e.msg
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '')
    .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, '')
    .replace(/(\/home\/|C:\\Users\\)[^\s/\\]+/gi, '$1…')
    .replace(/\b\d{4,}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export interface SearchLink { label: string; url: string }

export function searchLinks(query: string, platform: Platform | null, lang: Lang): SearchLink[] {
  const q = encodeURIComponent(query);
  const links: SearchLink[] = [{ label: lang === 'fr' ? 'Recherche web' : 'Web search', url: 'https://duckduckgo.com/?q=' + q }];
  if (platform === 'windows') links.push({ label: 'Microsoft Learn', url: 'https://learn.microsoft.com/search/?terms=' + q });
  else links.push({ label: 'Stack Overflow', url: 'https://stackoverflow.com/search?q=' + q });
  links.push({ label: 'GitHub', url: 'https://github.com/search?type=issues&q=' + q });
  return links;
}
