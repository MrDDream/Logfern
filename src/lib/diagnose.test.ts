import { describe, expect, it } from 'vitest';
import { diagnose, RULE_IDS } from './diagnose';
import { parseAll } from './parse';
import type { LogEntry } from './types';

/** Entrée issue d'une ligne de texte (analysée comme le ferait l'application). */
const line = (text: string): LogEntry => parseAll(text).entries[0];
/** Événement Windows minimal. */
const win = (provider: string, id: string, lv: LogEntry['lv'] = 'error'): LogEntry => ({
  id: 0, n: 1, raw: '', extra: [], lv, level: lv === 'none' ? null : lv, levelGuess: false, format: 'windows', time: null, msg: 'Event ' + id, source: provider, fields: null,
  win: { id, provider, data: {}, system: {} },
});
const E = '2026-11-27 10:00:00 ERROR ';
const W = '2026-11-27 10:00:00 WARN ';
const access = (path: string, status: number) => line('192.0.2.7 - - [27/Nov/2026:10:12:03 +0000] "GET ' + path + ' HTTP/1.1" ' + status + ' 512 "-" "curl/8.5.0"');

// Au moins un exemple positif par règle
const POSITIVE: Record<string, LogEntry> = {
  'win-service-crash': win('Service Control Manager', '7031'),
  'win-service-start': win('Service Control Manager', '7000'),
  'win-unexpected-shutdown': win('Microsoft-Windows-Kernel-Power', '41', 'fatal'),
  'win-app-crash': win('Application Error', '1000'),
  'win-logon-failure': win('Microsoft-Windows-Security-Auditing', '4625', 'warn'),
  'win-lockout': win('Microsoft-Windows-Security-Auditing', '4740', 'info'),
  'win-disk': win('disk', '153', 'warn'),
  'win-whea': win('Microsoft-Windows-WHEA-Logger', '18'),
  'win-dcom': win('Microsoft-Windows-DistributedCOM', '10016'),
  'win-network': win('Microsoft-Windows-DNS Client Events', '1014', 'warn'),
  'win-tls': win('Schannel', '36887'),
  'win-update': win('Microsoft-Windows-WindowsUpdateClient', '20'),
  'win-memory': win('Microsoft-Windows-Resource-Exhaustion-Detector', '2004', 'warn'),
  'win-log-cleared': win('Microsoft-Windows-Eventlog', '1102', 'info'),
  'win-defender': win('Microsoft-Windows-Windows Defender', '1116', 'warn'),
  'win-time': win('Microsoft-Windows-Time-Service', '129', 'warn'),
  'win-iis': win('Microsoft-Windows-WAS', '5002'),
  'win-gpo': win('Microsoft-Windows-GroupPolicy', '1058'),
  'win-ad-replication': win('NTDS Replication', '2042'),
  'win-task': win('Microsoft-Windows-TaskScheduler', '101'),
  'win-sql-login': win('MSSQLSERVER', '18456', 'info'),
  'win-sql-storage': win('MSSQL$PROD', '9002'),
  'win-hyperv': win('Microsoft-Windows-Hyper-V-VMMS', '16060'),
  'win-rdp': win('TermDD', '56'),
  'win-bitlocker': win('Microsoft-Windows-BitLocker-API', '853'),
  'win-dns-server': win('Microsoft-Windows-DNS-Server-Service', '4013', 'warn'),
  'win-dhcp': win('Microsoft-Windows-DHCP-Server', '1046'),
  'win-print': win('Microsoft-Windows-PrintService', '372'),
  oom: line('Nov 27 10:12:03 srv kernel: Out of memory: Killed process 1234 (java)'),
  segfault: line('Nov 27 10:12:03 srv kernel: app[42]: segfault at 0 ip 00007f error 4 in libfoo.so'),
  'ssh-bruteforce': line('Nov 27 10:12:03 srv sshd[42]: Failed password for root from 192.0.2.1 port 5000 ssh2'),
  'disk-full': line(E + 'write /var/lib/app/x: No space left on device'),
  permission: line(E + 'open /etc/app/key.pem: Permission denied'),
  'too-many-files': line(E + 'accept: Too many open files'),
  'port-in-use': line(E + 'listen tcp :8080: bind: address already in use'),
  'systemd-failed': line('Nov 27 10:12:03 srv systemd[1]: Failed to start nginx.service - A high performance web server.'),
  'io-error': line('Nov 27 10:12:03 srv kernel: blk_update_request: I/O error, dev sda, sector 12345'),
  'kernel-hang': line('Nov 27 10:12:03 srv kernel: INFO: task jbd2:123 blocked for more than 120 seconds.'),
  'firewall-block': line('Nov 27 10:12:03 srv kernel: [UFW BLOCK] IN=eth0 OUT= SRC=192.0.2.9 DST=192.0.2.10 PROTO=TCP DPT=23'),
  'container-health': line(W + 'Back-off restarting failed container api in pod api-1'),
  'conn-refused': line(E + 'dial tcp 192.0.2.5:9000: connect: connection refused'),
  timeout: line(E + 'request to billing service timed out after 30s'),
  dns: line(E + 'getaddrinfo ENOTFOUND api.internal'),
  'tls-cert': line(E + 'x509: certificate has expired or is not yet valid'),
  upstream: line(E + 'upstream timed out (110: Connection timed out) while reading response header from upstream'),
  'http-5xx': access('/api/users', 502),
  'http-scan': access('/wp-login.php', 404),
  'http-429': access('/api/search', 429),
  'java-oom': line(E + 'java.lang.OutOfMemoryError: Java heap space'),
  'null-ref': line(E + 'java.lang.NullPointerException: Cannot invoke "String.length()"'),
  python: line(E + 'Traceback (most recent call last):'),
  unhandled: line(E + 'UnhandledPromiseRejectionWarning: Error: boom'),
  'db-conn': line(E + 'FATAL: remaining connection slots are reserved for non-replication superuser connections'),
  'db-auth': line(E + 'password authentication failed for user "app"'),
  'db-deadlock': line(E + 'deadlock detected'),
  'k8s-image': line(W + 'Failed to pull image "registry.local/app:1.2": ErrImagePull'),
  'k8s-scheduling': line(W + 'FailedScheduling: 0/3 nodes are available: 3 Insufficient memory.'),
  'k8s-evicted': line(W + 'The node was low on resource: ephemeral-storage.'),
  'k8s-probe': line(W + 'Readiness probe failed: Get "http://10.0.0.5:8080/healthz": context deadline exceeded'),
  'docker-daemon': line(E + 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?'),
  'nginx-limits': line('2026/11/27 10:12:03 [error] 1234#1234: *5 client intended to send too large body: 20971520 bytes'),
  'pg-storage': line('2026-11-27 10:12:03.123 UTC [1] LOG:  database system was not properly shut down; automatic recovery in progress'),
  'mysql-storage': line('2026-11-27T10:12:03.123456Z 0 [ERROR] [MY-012592] [InnoDB] Operating system error number 28 in a file operation.'),
  redis: line(E + 'MISCONF Redis is configured to save RDB snapshots, but it is currently not able to persist on disk'),
  mongo: line(E + 'MongoServerSelectionError: connection timed out'),
  'android-crash': line('11-27 10:12:03.123  1234  5678 E AndroidRuntime: FATAL EXCEPTION: main'),
};

describe('règles de diagnostic', () => {
  it('chaque règle a un exemple', () => {
    expect(Object.keys(POSITIVE).sort()).toEqual([...RULE_IDS].sort());
  });

  it.each(Object.entries(POSITIVE))('%s est reconnue', (id, entry) => {
    expect(diagnose(entry).map((r) => r.id)).toContain(id);
  });

  it('chaque règle est complète dans les deux langues', () => {
    for (const [id, entry] of Object.entries(POSITIVE)) {
      const rule = diagnose(entry).find((r) => r.id === id)!;
      for (const lang of ['en', 'fr'] as const) {
        expect(rule.title[lang].length).toBeGreaterThan(5);
        expect(rule.why[lang].length).toBeGreaterThan(20);
        expect(rule.steps[lang].length).toBeGreaterThan(1);
      }
      expect(rule.steps.fr).toHaveLength(rule.steps.en.length);
      expect(typeof rule.query(entry)).toBe('string');
    }
  });

  it.each([
    '2026-11-27 10:00:00 INFO Request handled in 12 ms',
    '2026-11-27 10:00:00 INFO connection pool ready (timeout=30s, permission mode=strict)',
    '2026-11-27 10:00:00 WARN config key cache.timeout is deprecated',
    '2026-11-27 10:00:00 WARN user alice: permission denied for report 12',
    '2026-11-27 10:00:00 ERROR invalid payload: field "name" is required',
    '2026-11-27 10:00:00 DEBUG upstream response received',
    'Nov 27 10:12:03 srv sshd[42]: Accepted publickey for deploy from 192.0.2.44 port 5000 ssh2',
    'Nov 27 10:12:03 srv systemd[1]: Started nginx.service - A high performance web server.',
  ])('ne déclenche rien sur une ligne anodine : %s', (text) => {
    expect(diagnose(line(text)).map((r) => r.id)).toEqual([]);
  });

  it('ne prend pas une page normale ou un /admin autorisé pour un scan', () => {
    expect(diagnose(access('/index.php', 404)).map((r) => r.id)).not.toContain('http-scan');
    expect(diagnose(access('/api/users', 200))).toEqual([]);
  });

  it('ignore un événement Windows d’un autre fournisseur avec le même identifiant', () => {
    expect(diagnose(win('SomeVendorApp', '7031'))).toEqual([]);
    expect(diagnose(win('SomeVendorApp', '1000'))).toEqual([]);
  });
});
