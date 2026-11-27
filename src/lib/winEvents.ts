// Libellés et gabarits de message des événements Windows courants, en anglais et en français.
// Les gabarits utilisent les champs de EventData : {param1}, {TargetUserName}, {Data0}…
// Un événement n'est reconnu que si son fournisseur correspond (les ID se recoupent entre fournisseurs).

import type { Lang } from './format';
import type { WinInfo } from './types';

interface Txt { en: string; fr: string }
interface Def { p: RegExp; ids: string[]; label: Txt; tpl?: Txt }

const SCM = /service control manager/i;
const SEC = /security-auditing/i;
const LOG = /eventlog/i;

const DEFS: Def[] = [
  // Gestionnaire de contrôle des services
  { p: SCM, ids: ['7000'], label: { en: 'Service failed to start', fr: 'Échec du démarrage d’un service' },
    tpl: { en: 'The {param1} service failed to start due to the following error: {param2}', fr: 'Le service {param1} n’a pas pu démarrer en raison de l’erreur suivante : {param2}' } },
  { p: SCM, ids: ['7001'], label: { en: 'Service dependency failed', fr: 'Échec d’une dépendance de service' },
    tpl: { en: 'The {param1} service depends on the {param2} service, which failed to start: {param3}', fr: 'Le service {param1} dépend du service {param2}, qui n’a pas pu démarrer : {param3}' } },
  { p: SCM, ids: ['7009'], label: { en: 'Service connection timeout', fr: 'Délai de connexion d’un service dépassé' },
    tpl: { en: 'A timeout was reached ({param1} ms) while waiting for the {param2} service to connect.', fr: 'Le délai d’attente ({param1} ms) a été dépassé lors de la connexion du service {param2}.' } },
  { p: SCM, ids: ['7011'], label: { en: 'Service transaction timeout', fr: 'Délai de transaction d’un service dépassé' },
    tpl: { en: 'A timeout ({param1} ms) was reached while waiting for a transaction response from the {param2} service.', fr: 'Le délai ({param1} ms) a été dépassé en attendant une réponse de transaction du service {param2}.' } },
  { p: SCM, ids: ['7022'], label: { en: 'Service hung on starting', fr: 'Service bloqué au démarrage' },
    tpl: { en: 'The {param1} service hung on starting.', fr: 'Le service {param1} s’est bloqué au démarrage.' } },
  { p: SCM, ids: ['7023'], label: { en: 'Service terminated with an error', fr: 'Service arrêté sur une erreur' },
    tpl: { en: 'The {param1} service terminated with the following error: {param2}', fr: 'Le service {param1} s’est arrêté avec l’erreur suivante : {param2}' } },
  { p: SCM, ids: ['7024'], label: { en: 'Service terminated with a specific error', fr: 'Service arrêté sur une erreur spécifique' },
    tpl: { en: 'The {param1} service terminated with service-specific error {param2}.', fr: 'Le service {param1} s’est arrêté avec l’erreur spécifique {param2}.' } },
  { p: SCM, ids: ['7026'], label: { en: 'Boot driver did not load', fr: 'Pilote de démarrage non chargé' },
    tpl: { en: 'The following boot-start or system-start driver(s) did not load: {param1}', fr: 'Le ou les pilotes de démarrage suivants n’ont pas été chargés : {param1}' } },
  { p: SCM, ids: ['7031'], label: { en: 'Service terminated unexpectedly', fr: 'Service arrêté de façon inattendue' },
    tpl: { en: 'The {param1} service terminated unexpectedly. It has done this {param2} time(s). Restart in {param3} ms.', fr: 'Le service {param1} s’est arrêté de façon inattendue ({param2} fois). Redémarrage dans {param3} ms.' } },
  { p: SCM, ids: ['7032'], label: { en: 'Service recovery action failed', fr: 'Échec de l’action de récupération d’un service' } },
  { p: SCM, ids: ['7034'], label: { en: 'Service crashed', fr: 'Service planté' },
    tpl: { en: 'The {param1} service terminated unexpectedly. It has done this {param2} time(s).', fr: 'Le service {param1} s’est arrêté de façon inattendue. Il l’a fait {param2} fois.' } },
  { p: SCM, ids: ['7036'], label: { en: 'Service state change', fr: 'Changement d’état d’un service' },
    tpl: { en: 'The {param1} service entered the {param2} state.', fr: 'Le service {param1} est entré dans l’état : {param2}.' } },
  { p: SCM, ids: ['7040'], label: { en: 'Service start type changed', fr: 'Type de démarrage d’un service modifié' },
    tpl: { en: 'The start type of the {param1} service was changed from {param2} to {param3}.', fr: 'Le type de démarrage du service {param1} est passé de {param2} à {param3}.' } },
  { p: SCM, ids: ['7045'], label: { en: 'New service installed', fr: 'Nouveau service installé' },
    tpl: { en: 'A service was installed: {ServiceName} ({ImagePath}).', fr: 'Un service a été installé : {ServiceName} ({ImagePath}).' } },

  // Audit de sécurité
  { p: SEC, ids: ['4624'], label: { en: 'Successful logon', fr: 'Ouverture de session réussie' },
    tpl: { en: 'Successful logon of {TargetDomainName}\\{TargetUserName} from {IpAddress} — logon type {LogonType}.', fr: 'Ouverture de session réussie pour {TargetDomainName}\\{TargetUserName} depuis {IpAddress} — type {LogonType}.' } },
  { p: SEC, ids: ['4625'], label: { en: 'Failed logon', fr: 'Échec d’ouverture de session' },
    tpl: { en: 'Failed logon for {TargetUserName} from {IpAddress} — logon type {LogonType}, status {Status}.', fr: 'Échec d’ouverture de session pour {TargetUserName} depuis {IpAddress} — type {LogonType}, statut {Status}.' } },
  { p: SEC, ids: ['4634'], label: { en: 'Logoff', fr: 'Fermeture de session' },
    tpl: { en: '{TargetDomainName}\\{TargetUserName} logged off.', fr: 'Fermeture de session de {TargetDomainName}\\{TargetUserName}.' } },
  { p: SEC, ids: ['4647'], label: { en: 'User-initiated logoff', fr: 'Déconnexion demandée par l’utilisateur' } },
  { p: SEC, ids: ['4648'], label: { en: 'Logon with explicit credentials', fr: 'Ouverture de session avec identifiants explicites' } },
  { p: SEC, ids: ['4672'], label: { en: 'Special privileges assigned', fr: 'Privilèges spéciaux attribués' },
    tpl: { en: 'Special privileges assigned to {SubjectDomainName}\\{SubjectUserName}.', fr: 'Privilèges spéciaux attribués à {SubjectDomainName}\\{SubjectUserName}.' } },
  { p: SEC, ids: ['4688'], label: { en: 'New process created', fr: 'Nouveau processus créé' },
    tpl: { en: 'Process {NewProcessName} started by {SubjectUserName}.', fr: 'Processus {NewProcessName} lancé par {SubjectUserName}.' } },
  { p: SEC, ids: ['4697'], label: { en: 'Service installed', fr: 'Service installé' } },
  { p: SEC, ids: ['4719'], label: { en: 'Audit policy changed', fr: 'Stratégie d’audit modifiée' } },
  { p: SEC, ids: ['4720'], label: { en: 'User account created', fr: 'Compte utilisateur créé' },
    tpl: { en: 'Account {TargetUserName} created by {SubjectUserName}.', fr: 'Compte {TargetUserName} créé par {SubjectUserName}.' } },
  { p: SEC, ids: ['4722'], label: { en: 'User account enabled', fr: 'Compte utilisateur activé' } },
  { p: SEC, ids: ['4723'], label: { en: 'Password change attempted', fr: 'Changement de mot de passe tenté' } },
  { p: SEC, ids: ['4724'], label: { en: 'Password reset attempted', fr: 'Réinitialisation de mot de passe tentée' } },
  { p: SEC, ids: ['4725'], label: { en: 'User account disabled', fr: 'Compte utilisateur désactivé' } },
  { p: SEC, ids: ['4726'], label: { en: 'User account deleted', fr: 'Compte utilisateur supprimé' } },
  { p: SEC, ids: ['4728', '4732'], label: { en: 'Member added to a group', fr: 'Membre ajouté à un groupe' } },
  { p: SEC, ids: ['4738'], label: { en: 'User account changed', fr: 'Compte utilisateur modifié' } },
  { p: SEC, ids: ['4740'], label: { en: 'User account locked out', fr: 'Compte utilisateur verrouillé' },
    tpl: { en: 'Account {TargetUserName} was locked out (caller: {TargetDomainName}).', fr: 'Le compte {TargetUserName} a été verrouillé (appelant : {TargetDomainName}).' } },
  { p: SEC, ids: ['4768'], label: { en: 'Kerberos TGT requested', fr: 'Ticket Kerberos (TGT) demandé' } },
  { p: SEC, ids: ['4769'], label: { en: 'Kerberos service ticket requested', fr: 'Ticket de service Kerberos demandé' } },
  { p: SEC, ids: ['4771'], label: { en: 'Kerberos pre-authentication failed', fr: 'Échec de pré-authentification Kerberos' } },
  { p: SEC, ids: ['4776'], label: { en: 'NTLM credential validation', fr: 'Validation d’identifiants (NTLM)' },
    tpl: { en: 'NTLM credential validation for {TargetUserName} from {Workstation}: {Status}.', fr: 'Validation d’identifiants NTLM pour {TargetUserName} depuis {Workstation} : {Status}.' } },
  { p: SEC, ids: ['4611'], label: { en: 'Trusted logon process registered', fr: 'Processus d’ouverture de session approuvé enregistré' },
    tpl: { en: 'Logon process {LogonProcessName} registered with the Local Security Authority.', fr: 'Le processus d’ouverture de session {LogonProcessName} s’est enregistré auprès de l’autorité de sécurité locale.' } },
  { p: SEC, ids: ['4616'], label: { en: 'System time changed', fr: 'Heure système modifiée' },
    tpl: { en: 'System time changed by {SubjectUserName} (process {ProcessName}).', fr: 'Heure système modifiée par {SubjectUserName} (processus {ProcessName}).' } },
  { p: SEC, ids: ['4673'], label: { en: 'Privileged service called', fr: 'Service privilégié appelé' },
    tpl: { en: '{SubjectUserName} called a privileged service ({PrivilegeList}) from {ProcessName}.', fr: '{SubjectUserName} a appelé un service privilégié ({PrivilegeList}) depuis {ProcessName}.' } },
  { p: SEC, ids: ['4674'], label: { en: 'Operation attempted on a privileged object', fr: 'Opération tentée sur un objet privilégié' },
    tpl: { en: '{SubjectUserName} attempted an operation on a privileged object ({PrivilegeList}) from {ProcessName}.', fr: '{SubjectUserName} a tenté une opération sur un objet privilégié ({PrivilegeList}) depuis {ProcessName}.' } },
  { p: SEC, ids: ['4689'], label: { en: 'Process exited', fr: 'Processus terminé' },
    tpl: { en: 'Process {ProcessName} exited (run by {SubjectUserName}).', fr: 'Le processus {ProcessName} s’est terminé (lancé par {SubjectUserName}).' } },
  { p: SEC, ids: ['4698'], label: { en: 'Scheduled task created', fr: 'Tâche planifiée créée' },
    tpl: { en: 'Scheduled task {TaskName} created by {SubjectUserName}.', fr: 'Tâche planifiée {TaskName} créée par {SubjectUserName}.' } },
  { p: SEC, ids: ['4699'], label: { en: 'Scheduled task deleted', fr: 'Tâche planifiée supprimée' },
    tpl: { en: 'Scheduled task {TaskName} deleted by {SubjectUserName}.', fr: 'Tâche planifiée {TaskName} supprimée par {SubjectUserName}.' } },
  { p: SEC, ids: ['4700', '4701', '4702'], label: { en: 'Scheduled task enabled, disabled or updated', fr: 'Tâche planifiée activée, désactivée ou modifiée' },
    tpl: { en: 'Scheduled task {TaskName} changed by {SubjectUserName}.', fr: 'Tâche planifiée {TaskName} modifiée par {SubjectUserName}.' } },
  { p: SEC, ids: ['4767'], label: { en: 'User account unlocked', fr: 'Compte utilisateur déverrouillé' },
    tpl: { en: 'Account {TargetUserName} unlocked by {SubjectUserName}.', fr: 'Compte {TargetUserName} déverrouillé par {SubjectUserName}.' } },
  { p: SEC, ids: ['4799'], label: { en: 'Group membership enumerated', fr: 'Membres d’un groupe énumérés' },
    tpl: { en: 'Members of the group {TargetUserName} enumerated by {SubjectUserName} ({CallerProcessName}).', fr: 'Membres du groupe {TargetUserName} énumérés par {SubjectUserName} ({CallerProcessName}).' } },
  { p: SEC, ids: ['5152'], label: { en: 'Packet blocked by the firewall', fr: 'Paquet bloqué par le pare-feu' },
    tpl: { en: 'Firewall blocked a packet ({Direction}, {Protocol}) from {SourceAddress}:{SourcePort} to {DestAddress}:{DestPort}.', fr: 'Le pare-feu a bloqué un paquet ({Direction}, {Protocol}) de {SourceAddress}:{SourcePort} vers {DestAddress}:{DestPort}.' } },
  { p: SEC, ids: ['5156'], label: { en: 'Connection allowed by the firewall', fr: 'Connexion autorisée par le pare-feu' },
    tpl: { en: 'Firewall allowed a connection ({Direction}, {Protocol}) from {SourceAddress}:{SourcePort} to {DestAddress}:{DestPort} for {Application}.', fr: 'Le pare-feu a autorisé une connexion ({Direction}, {Protocol}) de {SourceAddress}:{SourcePort} vers {DestAddress}:{DestPort} pour {Application}.' } },
  { p: SEC, ids: ['5157'], label: { en: 'Connection blocked by the firewall', fr: 'Connexion bloquée par le pare-feu' },
    tpl: { en: 'Firewall blocked a connection ({Direction}, {Protocol}) from {SourceAddress}:{SourcePort} to {DestAddress}:{DestPort} for {Application}.', fr: 'Le pare-feu a bloqué une connexion ({Direction}, {Protocol}) de {SourceAddress}:{SourcePort} vers {DestAddress}:{DestPort} pour {Application}.' } },
  { p: SEC, ids: ['5158'], label: { en: 'Bind to a local port permitted', fr: 'Liaison à un port local autorisée' },
    tpl: { en: 'Firewall permitted {Application} to bind to local port {SourcePort} ({Protocol}).', fr: 'Le pare-feu a autorisé {Application} à se lier au port local {SourcePort} ({Protocol}).' } },
  { p: SEC, ids: ['5379'], label: { en: 'Credential Manager credentials read', fr: 'Identifiants du Gestionnaire d’identification lus' },
    tpl: { en: 'Credential Manager credentials read by {SubjectUserName} (target {TargetName}).', fr: 'Identifiants du Gestionnaire d’identification lus par {SubjectUserName} (cible {TargetName}).' } },
  { p: SEC, ids: ['4798'], label: { en: 'User’s local groups enumerated', fr: 'Groupes locaux d’un utilisateur énumérés' } },
  { p: SEC, ids: ['5140'], label: { en: 'Network share accessed', fr: 'Partage réseau consulté' } },

  // Journal d'événements, alimentation, arrêts
  { p: LOG, ids: ['1102'], label: { en: 'Audit log cleared', fr: 'Journal d’audit effacé' } },
  { p: LOG, ids: ['6005'], label: { en: 'Event log service started', fr: 'Service du journal des événements démarré' } },
  { p: LOG, ids: ['6006'], label: { en: 'Event log service stopped', fr: 'Service du journal des événements arrêté' } },
  { p: LOG, ids: ['6008'], label: { en: 'Previous shutdown was unexpected', fr: 'Arrêt précédent inattendu' } },
  { p: LOG, ids: ['6013'], label: { en: 'System uptime', fr: 'Durée de fonctionnement du système' } },
  { p: /kernel-power/i, ids: ['41'], label: { en: 'Rebooted without a clean shutdown', fr: 'Redémarrage sans arrêt propre' } },
  { p: /kernel-general/i, ids: ['12'], label: { en: 'Operating system started', fr: 'Démarrage du système' } },
  { p: /kernel-general/i, ids: ['13'], label: { en: 'Operating system shut down', fr: 'Arrêt du système' } },
  { p: /user32/i, ids: ['1074'], label: { en: 'Shutdown or restart requested', fr: 'Arrêt ou redémarrage demandé' } },

  // Applications
  { p: /application error/i, ids: ['1000'], label: { en: 'Application crash', fr: 'Plantage d’application' },
    tpl: { en: 'Application {Data0} crashed (faulting module {Data3}, exception code {Data6}).', fr: 'L’application {Data0} a planté (module {Data3}, code d’exception {Data6}).' } },
  { p: /application hang/i, ids: ['1002'], label: { en: 'Application hang', fr: 'Application bloquée' },
    tpl: { en: 'Application {Data0} stopped responding and was closed.', fr: 'L’application {Data0} ne répondait plus et a été fermée.' } },
  { p: /windows error reporting/i, ids: ['1001'], label: { en: 'Windows Error Reporting', fr: 'Rapport d’erreurs Windows' } },
  { p: /powershell/i, ids: ['4104'], label: { en: 'PowerShell script block executed', fr: 'Bloc de script PowerShell exécuté' } },

  // Matériel, disques, système de fichiers
  { p: /^disk$|\\disk$/i, ids: ['7'], label: { en: 'Bad block on disk', fr: 'Bloc défectueux sur un disque' } },
  { p: /^disk$|\\disk$/i, ids: ['11'], label: { en: 'Disk controller error', fr: 'Erreur du contrôleur de disque' } },
  { p: /^disk$|\\disk$/i, ids: ['51'], label: { en: 'Error during paging operation', fr: 'Erreur pendant une opération de pagination' } },
  { p: /^disk$|\\disk$/i, ids: ['153'], label: { en: 'Disk I/O retried', fr: 'E/S disque retentée' } },
  { p: /stor(ahci|nvme|port)|iastor/i, ids: ['129'], label: { en: 'Storage device reset', fr: 'Réinitialisation du périphérique de stockage' } },
  { p: /ntfs/i, ids: ['55', '98'], label: { en: 'File system corruption', fr: 'Corruption du système de fichiers' } },
  { p: /whea-logger/i, ids: ['17', '18', '19', '47'], label: { en: 'Hardware error (WHEA)', fr: 'Erreur matérielle (WHEA)' } },
  { p: /kernel-pnp/i, ids: ['219'], label: { en: 'Driver failed to load', fr: 'Échec du chargement d’un pilote' } },
  { p: /resource-exhaustion/i, ids: ['2004'], label: { en: 'Low virtual memory', fr: 'Mémoire virtuelle insuffisante' } },

  // Réseau, DCOM, domaine
  { p: /dns client/i, ids: ['1014'], label: { en: 'DNS name resolution timeout', fr: 'Délai de résolution DNS dépassé' } },
  { p: /schannel/i, ids: ['36871', '36874', '36887', '36888'], label: { en: 'TLS / Schannel error', fr: 'Erreur TLS / Schannel' } },
  { p: /distributedcom/i, ids: ['10016'], label: { en: 'DCOM permission denied', fr: 'Autorisation DCOM refusée' } },
  { p: /distributedcom/i, ids: ['10010'], label: { en: 'DCOM server did not register', fr: 'Le serveur DCOM ne s’est pas enregistré' } },
  { p: /netlogon/i, ids: ['5719'], label: { en: 'No domain controller available', fr: 'Aucun contrôleur de domaine disponible' } },
  { p: /grouppolicy/i, ids: ['1129'], label: { en: 'Group Policy: no network connectivity', fr: 'Stratégie de groupe : pas de connectivité réseau' } },
  { p: /time-service/i, ids: ['129', '134'], label: { en: 'Time synchronization problem', fr: 'Problème de synchronisation de l’heure' } },
  { p: /windowsupdateclient/i, ids: ['19'], label: { en: 'Update installed', fr: 'Mise à jour installée' } },
  { p: /windowsupdateclient/i, ids: ['20'], label: { en: 'Update failed to install', fr: 'Échec d’installation d’une mise à jour' } },
  { p: /windows defender/i, ids: ['1116', '1117'], label: { en: 'Malware detected / action taken', fr: 'Logiciel malveillant détecté / action effectuée' } },
];

// ---------- Valeurs codées : %%NNNN, types d'ouverture de session, codes NTSTATUS ----------

/** Paramètres de message (`%%NNNN`) que Windows remplace à l'affichage. */
const PARAMS: Record<string, Txt> = {
  '1832': { en: 'Identification', fr: 'Identification' }, '1833': { en: 'Impersonation', fr: 'Emprunt d’identité' }, '1840': { en: 'Delegation', fr: 'Délégation' },
  '1842': { en: 'Yes', fr: 'Oui' }, '1843': { en: 'No', fr: 'Non' },
  '1936': { en: 'Default token (no elevation)', fr: 'Jeton par défaut (sans élévation)' }, '1937': { en: 'Full token (elevated)', fr: 'Jeton complet (élevé)' }, '1938': { en: 'Limited token', fr: 'Jeton limité' },
  '2310': { en: 'Account currently disabled', fr: 'Compte actuellement désactivé' }, '2313': { en: 'Unknown user name or bad password', fr: 'Nom d’utilisateur inconnu ou mot de passe incorrect' },
  '14592': { en: 'Inbound', fr: 'Entrant' }, '14593': { en: 'Outbound', fr: 'Sortant' }, '14594': { en: 'Forward', fr: 'Transfert' }, '14595': { en: 'Bidirectional', fr: 'Bidirectionnel' },
  '14608': { en: 'Resource Assignment', fr: 'Attribution de ressources' }, '14609': { en: 'Listen', fr: 'Écoute' }, '14610': { en: 'Receive/Accept', fr: 'Réception/Acceptation' }, '14611': { en: 'Connect', fr: 'Connexion' },
};

const LOGON_TYPES: Record<string, Txt> = {
  '2': { en: 'Interactive', fr: 'Interactive' }, '3': { en: 'Network', fr: 'Réseau' }, '4': { en: 'Batch', fr: 'Tâche planifiée' }, '5': { en: 'Service', fr: 'Service' },
  '7': { en: 'Unlock', fr: 'Déverrouillage' }, '8': { en: 'Network (cleartext)', fr: 'Réseau (texte clair)' }, '9': { en: 'New credentials', fr: 'Nouveaux identifiants' },
  '10': { en: 'Remote Desktop', fr: 'Bureau à distance' }, '11': { en: 'Cached credentials', fr: 'Identifiants en cache' },
};

const NTSTATUS: Record<string, Txt> = {
  '0x0': { en: 'success', fr: 'succès' },
  '0xc000005e': { en: 'no logon server available', fr: 'aucun serveur d’ouverture de session disponible' },
  '0xc0000064': { en: 'user name does not exist', fr: 'nom d’utilisateur inexistant' },
  '0xc000006a': { en: 'wrong password', fr: 'mot de passe incorrect' },
  '0xc000006d': { en: 'bad user name or password', fr: 'nom d’utilisateur ou mot de passe incorrect' },
  '0xc000006e': { en: 'account restriction', fr: 'restriction de compte' },
  '0xc000006f': { en: 'outside authorised hours', fr: 'hors des heures autorisées' },
  '0xc0000070': { en: 'workstation not allowed', fr: 'poste de travail non autorisé' },
  '0xc0000071': { en: 'password expired', fr: 'mot de passe expiré' },
  '0xc0000072': { en: 'account disabled', fr: 'compte désactivé' },
  '0xc0000133': { en: 'clocks out of sync', fr: 'horloges désynchronisées' },
  '0xc000015b': { en: 'logon type not granted', fr: 'type d’ouverture de session non accordé' },
  '0xc0000193': { en: 'account expired', fr: 'compte expiré' },
  '0xc0000224': { en: 'password must be changed', fr: 'le mot de passe doit être changé' },
  '0xc0000234': { en: 'account locked out', fr: 'compte verrouillé' },
};

const PROTOCOLS: Record<string, string> = { '1': 'ICMP', '6': 'TCP', '17': 'UDP', '47': 'GRE', '58': 'ICMPv6' };

/** Droits d'accès des événements d'audit de fichiers et d'objets (4656, 4663…). */
const ACCESS: Record<string, Txt> = {
  '1537': { en: 'DELETE', fr: 'Suppression' }, '1538': { en: 'READ_CONTROL', fr: 'Lecture des autorisations' }, '1539': { en: 'WRITE_DAC', fr: 'Modification des autorisations' },
  '1540': { en: 'WRITE_OWNER', fr: 'Changement de propriétaire' }, '1541': { en: 'SYNCHRONIZE', fr: 'Synchronisation' },
  '4416': { en: 'ReadData / ListDirectory', fr: 'Lecture de données / liste du dossier' }, '4417': { en: 'WriteData / AddFile', fr: 'Écriture de données / ajout de fichier' },
  '4418': { en: 'AppendData / AddSubdirectory', fr: 'Ajout de données / de sous-dossier' }, '4419': { en: 'ReadEA', fr: 'Lecture des attributs étendus' }, '4420': { en: 'WriteEA', fr: 'Écriture des attributs étendus' },
  '4421': { en: 'Execute / Traverse', fr: 'Exécution / parcours' }, '4422': { en: 'DeleteChild', fr: 'Suppression d’un enfant' }, '4423': { en: 'ReadAttributes', fr: 'Lecture des attributs' }, '4424': { en: 'WriteAttributes', fr: 'Écriture des attributs' },
};

/** Comptes et groupes intégrés (SID bien connus). */
const SIDS: Record<string, Txt> = {
  'S-1-0-0': { en: 'Nobody', fr: 'Personne' }, 'S-1-1-0': { en: 'Everyone', fr: 'Tout le monde' }, 'S-1-5-7': { en: 'Anonymous', fr: 'Anonyme' },
  'S-1-5-11': { en: 'Authenticated Users', fr: 'Utilisateurs authentifiés' }, 'S-1-5-18': { en: 'SYSTEM', fr: 'SYSTEM (système local)' },
  'S-1-5-19': { en: 'LOCAL SERVICE', fr: 'SERVICE LOCAL' }, 'S-1-5-20': { en: 'NETWORK SERVICE', fr: 'SERVICE RÉSEAU' },
  'S-1-5-32-544': { en: 'Administrators', fr: 'Administrateurs' }, 'S-1-5-32-545': { en: 'Users', fr: 'Utilisateurs' }, 'S-1-5-32-546': { en: 'Guests', fr: 'Invités' },
  'S-1-5-32-551': { en: 'Backup Operators', fr: 'Opérateurs de sauvegarde' }, 'S-1-5-32-555': { en: 'Remote Desktop Users', fr: 'Utilisateurs du Bureau à distance' },
};
/** Comptes et groupes de domaine, reconnus par leur dernier numéro (RID). */
const RIDS: Record<string, Txt> = {
  '500': { en: 'Administrator account', fr: 'Compte Administrateur' }, '501': { en: 'Guest account', fr: 'Compte Invité' }, '502': { en: 'krbtgt account', fr: 'Compte krbtgt' },
  '512': { en: 'Domain Admins', fr: 'Admins du domaine' }, '513': { en: 'Domain Users', fr: 'Utilisateurs du domaine' }, '515': { en: 'Domain Computers', fr: 'Ordinateurs du domaine' },
  '516': { en: 'Domain Controllers', fr: 'Contrôleurs de domaine' }, '518': { en: 'Schema Admins', fr: 'Administrateurs du schéma' }, '519': { en: 'Enterprise Admins', fr: 'Administrateurs de l’entreprise' },
};

/** Privilèges Windows les plus sensibles. */
const PRIVILEGES: Record<string, Txt> = {
  SeTcbPrivilege: { en: 'act as part of the operating system', fr: 'agir en tant que partie du système d’exploitation' },
  SeDebugPrivilege: { en: 'debug programs', fr: 'déboguer les programmes' },
  SeBackupPrivilege: { en: 'back up files and directories', fr: 'sauvegarder les fichiers et les répertoires' },
  SeRestorePrivilege: { en: 'restore files and directories', fr: 'restaurer les fichiers et les répertoires' },
  SeTakeOwnershipPrivilege: { en: 'take ownership of files or other objects', fr: 'prendre possession de fichiers ou d’autres objets' },
  SeSecurityPrivilege: { en: 'manage auditing and the security log', fr: 'gérer l’audit et le journal de sécurité' },
  SeLoadDriverPrivilege: { en: 'load and unload device drivers', fr: 'charger et décharger les pilotes de périphériques' },
  SeImpersonatePrivilege: { en: 'impersonate a client after authentication', fr: 'emprunter l’identité d’un client après authentification' },
  SeAssignPrimaryTokenPrivilege: { en: 'replace a process-level token', fr: 'remplacer un jeton de niveau processus' },
  SeSystemEnvironmentPrivilege: { en: 'modify firmware environment values', fr: 'modifier les valeurs d’environnement du microprogramme' },
  SeShutdownPrivilege: { en: 'shut down the system', fr: 'arrêter le système' },
  SeRemoteShutdownPrivilege: { en: 'force shutdown from a remote system', fr: 'forcer l’arrêt à partir d’un système distant' },
  SeAuditPrivilege: { en: 'generate security audits', fr: 'générer des audits de sécurité' },
  SeCreateTokenPrivilege: { en: 'create a token object', fr: 'créer un objet-jeton' },
  SeEnableDelegationPrivilege: { en: 'enable accounts to be trusted for delegation', fr: 'permettre l’approbation de comptes pour la délégation' },
  SeSystemtimePrivilege: { en: 'change the system time', fr: 'modifier l’heure système' },
};

/** Codes d'échec Kerberos (événements 4768, 4769, 4771). */
const KERBEROS: Record<string, Txt> = {
  '0x6': { en: 'unknown user name', fr: 'nom d’utilisateur inconnu' }, '0x7': { en: 'unknown service', fr: 'service inconnu' },
  '0x12': { en: 'account disabled, expired or locked', fr: 'compte désactivé, expiré ou verrouillé' }, '0x17': { en: 'password expired', fr: 'mot de passe expiré' },
  '0x18': { en: 'wrong password', fr: 'mot de passe incorrect' }, '0x20': { en: 'ticket expired', fr: 'ticket expiré' }, '0x25': { en: 'clocks out of sync', fr: 'horloges désynchronisées' },
};
const ENCRYPTION: Record<string, string> = { '0x1': 'DES-CBC-CRC', '0x3': 'DES-CBC-MD5', '0x11': 'AES128', '0x12': 'AES256', '0x17': 'RC4-HMAC', '0x18': 'RC4-HMAC-EXP' };

const hexKey = (v: string) => v.toLowerCase().replace(/^0x0+(?=.)/, '0x');

/**
 * Signification d'une valeur codée d'un événement Windows, ou chaîne vide si elle n'est pas connue.
 * Exemples : Direction=%%14592 → « Entrant », LogonType=3 → « Réseau », Status=0xC000006A → « mot de passe incorrect »,
 * SubjectUserSid=S-1-5-18 → « SYSTEM », PrivilegeList=SeDebugPrivilege → « déboguer les programmes ».
 * @param eventId identifiant de l'événement : le sens de certains champs en dépend (Status des événements Kerberos)
 */
export function winValueLabel(key: string, value: string, lang: Lang, eventId = ''): string {
  const v = value.trim();
  if (!v) return '';
  // Un ou plusieurs paramètres de message (les listes de droits en contiennent plusieurs)
  if (/^(%%\d+\s*)+$/.test(v)) {
    const labels = (v.match(/\d+/g) || []).map((n) => (PARAMS[n] ?? ACCESS[n])?.[lang]);
    return labels.every(Boolean) ? labels.join(', ') : '';
  }
  if (key === 'LogonType') return LOGON_TYPES[v]?.[lang] ?? '';
  if (key === 'Status' || key === 'SubStatus' || key === 'FailureReason' || key === 'FailureCode') {
    if (/^(4768|4769|4771)$/.test(eventId)) return KERBEROS[hexKey(v)]?.[lang] ?? '';
    return NTSTATUS[hexKey(v)]?.[lang] ?? '';
  }
  if (key === 'Protocol') return PROTOCOLS[v] ?? '';
  if (key === 'TicketEncryptionType') return ENCRYPTION[hexKey(v)] ?? '';
  if (/^S-1-\d+(-\d+)+$/.test(v)) {
    const known = SIDS[v]?.[lang];
    if (known) return known;
    // SID de domaine : S-1-5-21-…-RID
    const rid = /^S-1-5-21-/.test(v) ? RIDS[v.slice(v.lastIndexOf('-') + 1)]?.[lang] : undefined;
    return rid ?? '';
  }
  if (key === 'PrivilegeList' || key === 'EnabledPrivilegeList' || key === 'DisabledPrivilegeList') {
    const names = v.split(/\s+/).filter(Boolean);
    const labels = names.map((n) => PRIVILEGES[n]?.[lang]).filter(Boolean);
    return labels.length === names.length || (labels.length > 0 && names.length <= 3) ? labels.join(' ; ') : '';
  }
  return '';
}

/** Valeur prête à insérer dans un message : libellé seul pour %%NNNN, « valeur (libellé) » sinon. */
function shown(key: string, value: string, lang: Lang, eventId: string): string {
  const label = winValueLabel(key, value, lang, eventId);
  if (!label) return value;
  return /^(%%\d+\s*)+$/.test(value.trim()) || key === 'Protocol' ? label : value + ' (' + label + ')';
}

function find(id: string, provider: string): Def | undefined {
  return DEFS.find((d) => d.ids.includes(id) && d.p.test(provider));
}

/** Libellé court d'un événement connu (« Service terminated unexpectedly »), sinon chaîne vide. */
export function winEventLabel(id: string, provider: string, lang: Lang): string {
  const d = find(id, provider);
  return d ? d.label[lang] : '';
}

/** Message lisible : gabarit rempli si tous les champs existent, sinon libellé + principaux champs. */
export function winMessage(win: WinInfo, lang: Lang): string {
  const d = find(win.id, win.provider);
  if (d?.tpl) {
    let ok = true;
    const out = d.tpl[lang].replace(/\{(\w+)\}/g, (_, k: string) => {
      const v = win.data[k];
      if (v === undefined || v === '') { ok = false; return ''; }
      return shown(k, v, lang, win.id);
    });
    if (ok) return out;
  }
  const parts = summaryFields(win.data, lang, win.id);
  const head = (lang === 'fr' ? 'Événement ' : 'Event ') + win.id + (d ? ' · ' + d.label[lang] : '');
  return head + (parts.length ? ' — ' + parts.join(' · ') : '');
}

const HINTS = ['TargetUserName', 'SubjectUserName', 'IpAddress', 'WorkstationName', 'LogonType', 'Status', 'FailureReason', 'NewProcessName', 'CommandLine', 'ServiceName', 'ImagePath', 'param1', 'param2', 'AppName', 'Application', 'ProcessName', 'TargetDomainName'];

function summaryFields(data: Record<string, string>, lang: Lang, eventId: string): string[] {
  const parts: string[] = [];
  for (const k of HINTS) {
    const v = data[k];
    if (v !== undefined && v !== '' && v !== '-' && parts.length < 4) parts.push(k + '=' + shown(k, v, lang, eventId));
  }
  for (const k of Object.keys(data)) {
    if (parts.length >= 3) break;
    const v = data[k];
    if (!HINTS.includes(k) && v !== '' && String(v).length < 120) parts.push(k + '=' + shown(k, v, lang, eventId));
  }
  return parts;
}
