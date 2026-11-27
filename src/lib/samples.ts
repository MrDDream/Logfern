// Fichiers d'exemple générés de façon déterministe (graine fixe) pour essayer logfern.
// Les adresses IP utilisent les plages de documentation (RFC 5737).

import { pad, type Lang } from './format';

export type SampleKind = 'text' | 'json' | 'syslog' | 'access' | 'windows';

export const SAMPLE_KINDS: SampleKind[] = ['text', 'json', 'syslog', 'access', 'windows'];

const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Générateur pseudo-aléatoire congruentiel linéaire. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function helpers(r: () => number) {
  const pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length)];
  const num = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  return { pick, num };
}

export function makeSample(kind: SampleKind, lang: Lang): { text: string; name: string } {
  const base = lang === 'fr' ? 'exemple-' : 'sample-';
  if (kind === 'windows') return { text: makeWinSample(lang), name: base + 'windows.csv' };
  return { text: makeLogSample(kind, lang), name: base + kind + '.log' };
}

function makeLogSample(kind: Exclude<SampleKind, 'windows'>, lang: Lang): string {
  const r = rng(kind === 'text' ? 7 : kind === 'json' ? 11 : kind === 'syslog' ? 23 : 31);
  const { pick, num } = helpers(r);
  const fill = (s: string) =>
    s.replace(/\{a\}/g, () => String(num(80, 2400))).replace(/\{b\}/g, () => String(num(1000, 9999)))
      .replace(/\{c\}/g, () => String(num(10, 5000))).replace(/\{s\}/g, () => String(num(1, 5)))
      .replace(/\{p\}/g, () => String(num(85, 97))).replace(/\{x\}/g, () => String(num(2, 250)));
  type Lvl = 'info' | 'debug' | 'trace' | 'warn' | 'error';
  const MSG: Record<Lvl, string[]> = lang === 'fr' ? {
    info: ['Requête GET /api/projets traitée en {a} ms', 'Session ouverte pour l’utilisateur u-{b}', 'Synchronisation terminée : {c} éléments mis à jour', 'Cache rafraîchi ({c} clés)', 'Tâche planifiée « purge-sessions » terminée', 'Webhook reçu (push sur main)'],
    debug: ['Pool de connexions : {s}/20 actives', 'Payload reçu : {c} octets', 'Requête SQL exécutée en {s} ms'],
    trace: ['Entrée dans ProjetService.lister()', 'Sortie de AuthFilter.doFilter() en {s} ms'],
    warn: ['Temps de réponse élevé : {a} ms sur /api/recherche', 'Nouvel essai de connexion à la base ({s}/5)', 'Clé de configuration obsolète : cache.ttl', 'Disque /var/lib/app rempli à {p} %'],
    error: ['Échec de connexion à postgres:5432 : connexion refusée', 'Délai dépassé en appelant le service de paiement après 30000 ms', 'Impossible d’écrire /var/lib/app/upload/tmp-{b} : No space left on device'],
  } : {
    info: ['GET /api/projects handled in {a} ms', 'Session opened for user u-{b}', 'Sync finished: {c} items updated', 'Cache refreshed ({c} keys)', 'Scheduled job "purge-sessions" finished', 'Webhook received (push on main)'],
    debug: ['Connection pool: {s}/20 active', 'Payload received: {c} bytes', 'SQL query executed in {s} ms'],
    trace: ['Entering ProjectService.list()', 'Leaving AuthFilter.doFilter() after {s} ms'],
    warn: ['Slow response: {a} ms on /api/search', 'Retrying database connection ({s}/5)', 'Deprecated configuration key: cache.ttl', 'Disk /var/lib/app is {p}% full'],
    error: ['Failed to connect to postgres:5432: connection refused', 'Timed out calling the payment service after 30000 ms', 'Cannot write /var/lib/app/upload/tmp-{b}: No space left on device'],
  };
  let t = Date.now() - 4 * 3600 * 1000;
  const out: string[] = [];
  const tzm = -new Date().getTimezoneOffset();
  const tz = (tzm >= 0 ? '+' : '-') + pad(Math.floor(Math.abs(tzm) / 60)) + pad(Math.abs(tzm) % 60);
  for (let i = 0; i < 540; i++) {
    const burst = i > 310 && i < 360; // un incident au milieu du fichier
    t += burst ? num(40, 1600) : num(400, 50000);
    const d = new Date(t);
    const roll = r();
    const lvl: Lvl = burst
      ? roll < 0.55 ? 'error' : roll < 0.8 ? 'warn' : 'info'
      : roll < 0.03 ? 'error' : roll < 0.1 ? 'warn' : roll < 0.74 ? 'info' : roll < 0.94 ? 'debug' : 'trace';
    const hms = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    const ymd = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const ip = pick(['192.0.2.', '198.51.100.', '203.0.113.']) + num(2, 250);
    if (kind === 'text') {
      const LV = { error: 'ERROR', warn: 'WARN ', info: 'INFO ', debug: 'DEBUG', trace: 'TRACE' }[lvl];
      const logger = lvl === 'error' ? pick(['c.d.db.Pool', 'c.d.pay.Client', 'c.d.files.Storage']) : pick(['c.d.api.Server', 'c.d.db.Pool', 'c.d.jobs.Scheduler', 'c.d.auth.Session']);
      out.push(ymd + ' ' + hms + ',' + pad(d.getMilliseconds(), 3) + ' ' + LV + ' [' + pick(['main', 'worker-1', 'worker-3', 'http-nio-8080-exec-2']) + '] ' + logger + ' - ' + fill(pick(MSG[lvl])));
      if (lvl === 'error' && r() < 0.35) {
        out.push('java.net.ConnectException: Connection refused');
        out.push('\tat java.base/sun.nio.ch.Net.connect0(Native Method)');
        out.push('\tat com.demo.db.Pool.acquire(Pool.java:118)');
        out.push('\tat com.demo.api.Server.handle(Server.java:42)');
      }
    } else if (kind === 'json') {
      if (r() < 0.6) {
        const st = lvl === 'error' ? pick([500, 502, 503]) : lvl === 'warn' ? pick([404, 401, 429]) : pick([200, 200, 200, 204, 304, 301]);
        out.push(JSON.stringify({
          level: 'info', ts: t / 1000, logger: 'http.log.access.log0', msg: 'handled request',
          request: { remote_ip: ip, proto: 'HTTP/2.0', method: pick(['GET', 'GET', 'GET', 'POST', 'PUT']), host: 'app.example.com', uri: pick(['/', '/api/projects', '/api/projects/' + num(1, 400), '/api/search?q=logs', '/assets/app.js']) },
          duration: num(1, 900) / 1000, size: num(200, 90000), status: st,
        }));
      } else {
        const pl = { trace: 10, debug: 20, info: 30, warn: 40, error: 50 }[lvl];
        const o: Record<string, unknown> = { level: pl, time: t, pid: 4121, hostname: 'srv-01', name: pick(['worker', 'api', 'scheduler']), msg: fill(pick(MSG[lvl])) };
        if (lvl === 'error') o.err = { type: 'TimeoutError', message: 'Operation timed out after 30000 ms', stack: 'TimeoutError: Operation timed out after 30000 ms\n    at Timeout._onTimeout (/app/src/queue.js:88:15)\n    at listOnTimeout (node:internal/timers:581:17)' };
        if (r() < 0.4) o.job = { name: pick(['thumbnails', 'csv-export', 'emails']), attempt: num(1, 3) };
        out.push(JSON.stringify(o));
      }
    } else if (kind === 'syslog') {
      const head = MON_EN[d.getMonth()] + ' ' + (d.getDate() < 10 ? ' ' + d.getDate() : d.getDate()) + ' ' + hms + ' srv-01 ';
      const iso = ymd + 'T' + hms + '.' + pad(d.getMilliseconds(), 3) + tz.slice(0, 3) + ':' + tz.slice(3);
      let L: string;
      if (lvl === 'error') L = pick([
        'sshd[' + num(2000, 9000) + ']: Failed password for invalid user admin from ' + ip + ' port ' + num(30000, 65000) + ' ssh2',
        'sshd[' + num(2000, 9000) + ']: Failed password for root from ' + ip + ' port ' + num(30000, 65000) + ' ssh2',
        'dockerd[912]: time="' + iso + '" level=error msg="Handler for POST /v1.45/containers/3f2a9c/start returned error: port is already allocated"',
      ]);
      else if (lvl === 'warn') L = pick([
        'kernel: [UFW BLOCK] IN=eth0 OUT= SRC=' + ip + ' DST=192.0.2.10 PROTO=TCP SPT=' + num(30000, 65000) + ' DPT=23',
        'systemd-resolved[640]: Using degraded feature set UDP instead of UDP+EDNS0 for DNS server 192.0.2.53.',
        'dockerd[912]: time="' + iso + '" level=warning msg="Health check for container 3f2a9c exceeded timeout"',
      ]);
      else L = pick([
        'CRON[' + num(2000, 9000) + ']: (root) CMD (cd / && run-parts --report /etc/cron.hourly)',
        'systemd[1]: Started apt-daily.service - Daily apt download activities.',
        'sshd[' + num(2000, 9000) + ']: Accepted publickey for deploy from 192.0.2.44 port ' + num(30000, 65000) + ' ssh2: ED25519',
        'systemd[1]: Starting systemd-tmpfiles-clean.service - Cleanup of Temporary Directories...',
        'dockerd[912]: time="' + iso + '" level=info msg="Container 3f2a9c is healthy"',
      ]);
      out.push(head + L);
    } else {
      const stt = lvl === 'error' ? pick([500, 502, 504]) : lvl === 'warn' ? pick([404, 404, 401, 403, 429]) : pick([200, 200, 200, 200, 304, 301, 206]);
      const path = lvl === 'warn' ? pick(['/wp-login.php', '/.env', '/admin', '/api/projects/' + num(1, 400)]) : pick(['/', '/api/projects', '/api/projects/' + num(1, 400), '/assets/app.' + num(1000, 9999) + '.js', '/login', '/api/search?q=caen']);
      const ua = pick(['Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0', 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', 'curl/8.5.0', 'Uptime-Kuma/2.0.0']);
      out.push(ip + ' - - [' + pad(d.getDate()) + '/' + MON_EN[d.getMonth()] + '/' + d.getFullYear() + ':' + hms + ' ' + tz + '] "' + pick(['GET', 'GET', 'GET', 'POST']) + ' ' + path + ' HTTP/1.1" ' + stt + ' ' + num(120, 80000) + ' "-" "' + ua + '"');
    }
  }
  return out.join('\n');
}

/** Export CSV façon Observateur d'événements, en-têtes et messages dans la langue choisie. */
function makeWinSample(lang: Lang): string {
  const r = rng(53);
  const { pick, num } = helpers(r);
  const q = (s: string) => '"' + String(s).replace(/"/g, '""') + '"';
  const fr = lang === 'fr';
  const head = fr ? 'Niveau,Date et heure,Source,ID de l’événement,Catégorie de la tâche' : 'Level,Date and Time,Source,Event ID,Task Category';
  const L = fr
    ? { fail: 'Échec de l’audit', ok: 'Succès de l’audit', crit: 'Critique', err: 'Erreur', warn: 'Avertissement', info: 'Information', none: 'Aucun' }
    : { fail: 'Audit Failure', ok: 'Audit Success', crit: 'Critical', err: 'Error', warn: 'Warning', info: 'Information', none: 'None' };
  let t = Date.now();
  const rows: string[] = [];
  for (let i = 0; i < 420; i++) {
    const burst = i > 80 && i < 130; // rafale d'échecs de connexion
    t -= burst ? num(2000, 20000) : num(30000, 260000);
    const d = new Date(t);
    const roll = r();
    let ev: [string, string, number, string, string];
    const date = fr
      ? pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
      : (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear() + ' ' + ((d.getHours() % 12) || 12) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM');
    const ip = pick(['203.0.113.', '198.51.100.']) + num(2, 250);
    const user = pick(['admin', 'administrator', 'test', 'backup']);
    const svc = pick(['Windows Update', 'Background Intelligent Transfer Service', 'Windows Modules Installer', 'Print Spooler']);
    if (burst && roll < 0.7) ev = [L.fail, 'Microsoft-Windows-Security-Auditing', 4625, 'Logon', fr
      ? 'Échec d’ouverture de session d’un compte.\n\nNom du compte : ' + user + '\nAdresse du réseau source : ' + ip + '\nType d’ouverture de session : 3'
      : 'An account failed to log on.\n\nAccount Name: ' + user + '\nSource Network Address: ' + ip + '\nLogon Type: 3'];
    else if (roll < 0.02) ev = [L.crit, 'Microsoft-Windows-Kernel-Power', 41, '(63)', fr ? 'Le système a redémarré sans s’arrêter correctement au préalable.' : 'The system has rebooted without cleanly shutting down first.'];
    else if (roll < 0.06) ev = [L.err, 'Service Control Manager', 7034, L.none, fr ? 'Le service Docker Desktop Service s’est arrêté de façon inattendue. Il l’a fait ' + num(1, 3) + ' fois.' : 'The Docker Desktop Service service terminated unexpectedly. It has done this ' + num(1, 3) + ' time(s).'];
    else if (roll < 0.09) {
      const app = pick(['explorer.exe', 'OneDrive.exe', 'Code.exe']);
      ev = [L.err, 'Application Error', 1000, '(100)', fr
        ? 'Nom de l’application défaillante : ' + app + ', version : 10.0.26100.' + num(1, 900) + '\nCode d’exception : 0xc0000005'
        : 'Faulting application name: ' + app + ', version: 10.0.26100.' + num(1, 900) + '\nException code: 0xc0000005'];
    } else if (roll < 0.15) ev = [L.warn, pick(['Microsoft-Windows-Time-Service', 'disk']), pick([129, 153]), L.none, fr
      ? pick(['Le fournisseur NtpClient n’a pas pu trouver de domaine pour la synchronisation.', 'L’opération d’E/S à l’adresse logique 0x' + num(100000, 999999).toString(16) + ' pour le disque 1 a été retentée.'])
      : pick(['NtpClient was unable to set a domain peer to use as a time source.', 'The IO operation at logical block address 0x' + num(100000, 999999).toString(16) + ' for Disk 1 was retried.'])];
    else if (roll < 0.35) ev = [L.ok, 'Microsoft-Windows-Security-Auditing', pick([4624, 4634, 4672]), pick(['Logon', 'Logoff', 'Special Logon']), fr
      ? pick(['L’ouverture de session d’un compte s’est déroulée avec succès.', 'Fermeture de session d’un compte.', 'Privilèges spéciaux attribués à la nouvelle ouverture de session.'])
      : pick(['An account was successfully logged on.', 'An account was logged off.', 'Special privileges assigned to new logon.'])];
    else if (roll < 0.45) ev = [L.info, 'Microsoft-Windows-WindowsUpdateClient', 19, fr ? 'Mises à jour Windows' : 'Windows Update Agent', fr
      ? 'Installation réussie : Windows a installé la mise à jour suivante : Mise à jour de la veille sécurité pour Microsoft Defender Antivirus (KB2267602).'
      : 'Installation Successful: Windows successfully installed the following update: Security Intelligence Update for Microsoft Defender Antivirus (KB2267602).'];
    else ev = [L.info, 'Service Control Manager', 7036, L.none, fr
      ? 'Le service ' + svc + ' est entré dans l’état : ' + pick(['en cours d’exécution', 'arrêté']) + '.'
      : 'The ' + svc + ' service entered the ' + pick(['running', 'stopped']) + ' state.'];
    rows.push([ev[0], date, ev[1], ev[2], ev[3], q(ev[4])].join(','));
  }
  return [head, ...rows].join('\r\n');
}
