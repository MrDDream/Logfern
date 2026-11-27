import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const rows = (page: Page) => page.locator('.tabpane:not([hidden]) .row:not(.head)');
const upload = (page: Page, name: string, text: string) =>
  page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

/** Une heure de journal JSON avec une rafale d'erreurs à 10:30 portant le même identifiant de requête. */
function burstLog(): string {
  const t0 = Date.UTC(2026, 10, 27, 10, 0, 0);
  const ts = (ms: number) => new Date(ms).toISOString();
  const lines: string[] = [];
  for (let i = 0; i < 120; i++) lines.push(JSON.stringify({ time: ts(t0 + i * 30000), level: 'info', msg: 'request handled', request_id: 'req-' + (1000 + i), name: 'api', status: 200 }));
  for (let i = 0; i < 30; i++) lines.push(JSON.stringify({ time: ts(t0 + 30 * 60000 + i * 2000), level: 'error', msg: 'connection refused to postgres (attempt ' + i + ')', request_id: 'req-9001', name: 'db', status: 500 }));
  return lines.sort().join('\n');
}

test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  (page as Page & { problems: string[] }).problems = problems;
  await page.goto('./');
});
test.afterEach(async ({ page }) => {
  expect((page as Page & { problems: string[] }).problems).toEqual([]);
});

test('recherche assistée au clavier, puis export CSV', async ({ page }) => {
  await upload(page, 'burst.log', burstLog());
  await expect(rows(page).first()).toBeVisible();
  const search = page.getByRole('combobox', { name: 'Search the logs' });
  await search.click();
  await search.pressSequentially('sta');
  await expect(page.getByRole('option')).toHaveText(['status:']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option')).toHaveText([/status:200/, /status:500/]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(search).toHaveValue('status:500 ');
  await expect(page.getByRole('tab', { selected: true })).toBeVisible();
  await expect(page.locator('.filters')).toContainText('30 / 150 entries');
  // Échap ferme d'abord la liste de suggestions, sans effacer la recherche
  await search.pressSequentially('re');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('status:500 re');
  await search.fill('status:500');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('menuitem', { name: 'CSV (spreadsheet)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('burst-filtered.csv');
  const csv = readFileSync(await file.path(), 'utf8');
  // Colonnes fixes, puis une colonne par champ du fichier
  expect(csv.split('\r\n')[0].replace(/^﻿/, '')).toMatch(/^line,time,level,source,message,.*\bstatus\b/);
  expect(csv.trim().split('\r\n')).toHaveLength(31);
});

test('rafale d’erreurs, zoom sur la frise, nouveautés et suivi d’un identifiant', async ({ page }) => {
  await upload(page, 'burst.log', burstLog());
  await expect(rows(page).first()).toBeVisible();

  await page.getByTitle('Detected issues and suggested fixes').click();
  const burst = page.getByRole('region', { name: 'Error bursts' });
  await expect(burst).toContainText('30 errors in');
  await burst.getByRole('button', { name: 'Show this period' }).click();
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toBeVisible();
  await expect(page.locator('.filters')).toContainText('/ 150 entries');

  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByRole('region', { name: 'New in the selected period' })).toContainText('connection refused to postgres');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Reset zoom' }).click();

  // Sélection d'une période à la souris, puis zoom dessus
  const a = (await page.locator('.bucket').nth(30).boundingBox())!;
  const b = (await page.locator('.bucket').nth(50).boundingBox())!;
  await page.mouse.move(a.x + 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 2, b.y + 20, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Zoom on this period' }).click();
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset zoom' }).click();

  // Les erreurs sont au milieu du fichier : hors de la fenêtre rendue tant qu'on ne filtre pas
  await page.locator('.chip', { hasText: 'Error' }).click();
  await rows(page).first().click();
  await page.getByRole('button', { name: /Follow this identifier : req-9001/ }).click();
  await expect(page.getByText(/Following req-9001: 30 entries over 58 s/)).toBeVisible();
  await expect(rows(page).first()).toHaveClass(/r-error/);
});

test('détail sous la liste, surlignage et colonne redimensionnable', async ({ page }) => {
  await page.getByRole('button', { name: /Nginx access/ }).click();
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole('button', { name: 'Display settings' }).click();
  await page.getByRole('button', { name: 'Below' }).click();
  await page.keyboard.press('Escape');
  await rows(page).nth(2).click();
  const list = (await page.locator('.tabpane:not([hidden]) .listpanel').boundingBox())!;
  const side = (await page.getByRole('complementary', { name: 'Entry details' }).boundingBox())!;
  expect(side.y).toBeGreaterThan(list.y + list.height - 1);
  expect(side.width).toBeGreaterThan(list.width - 2);

  await page.getByRole('button', { name: 'Saved filters and highlights' }).click();
  await page.getByLabel('Text to highlight').fill('curl');
  await page.getByRole('button', { name: 'Add' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.row.hl').first()).toBeVisible();

  // Élargir la colonne Source à la souris
  const before = (await rows(page).first().locator('.c-m').boundingBox())!.x;
  const grip = (await page.locator('.tabpane:not([hidden]) .col-resize').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 120, grip.y + grip.height / 2, { steps: 4 });
  await page.mouse.up();
  expect((await rows(page).first().locator('.c-m').boundingBox())!.x).toBeGreaterThan(before + 80);
});

test('fichier récent : rouvert depuis l’accueil avec ses filtres', async ({ page }) => {
  // Le sélecteur de fichiers natif ne s'automatise pas : on inscrit directement un fichier récent,
  // avec une poignée du système de fichiers privé du navigateur.
  const supported = await page.evaluate(async () => {
    if (!('showOpenFilePicker' in window)) return false;
    const dir = await navigator.storage.getDirectory();
    const handle = await dir.getFileHandle('recent.log', { create: true });
    const w = await handle.createWritable();
    await w.write('2026-11-27 10:00:00 ERROR [db] boom\n2026-11-27 10:00:01 INFO [api] ok\n2026-11-27 10:00:02 WARN [api] slow\n');
    await w.close();
    const file = await handle.getFile();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('logfern', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('recent')) req.result.createObjectStore('recent', { keyPath: 'key' }); };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('recent', 'readwrite');
        tx.objectStore('recent').put({
          key: file.name + '|' + file.size + '|' + file.lastModified, name: file.name, size: file.size, lastModified: file.lastModified, openedAt: Date.now(), handle,
          state: { query: 'api', regex: false, source: '', levels: { fatal: true, error: true, warn: true, info: true, debug: true, trace: true, none: true } },
        });
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    return true;
  });
  test.skip(!supported, 'accès aux fichiers non disponible dans ce navigateur');

  await page.reload();
  const recent = page.getByRole('region', { name: 'Recent files' });
  await expect(recent).toContainText('recent.log');
  await recent.getByRole('button', { name: /recent\.log/ }).click();
  // Les filtres mémorisés sont rétablis : seules les 2 lignes « api »
  await expect(page.getByRole('combobox', { name: 'Search the logs' })).toHaveValue('api');
  await expect(rows(page)).toHaveCount(2);

  // Un nouveau filtre est mémorisé à son tour
  await page.getByRole('combobox', { name: 'Search the logs' }).fill('boom');
  await expect(rows(page)).toHaveCount(1);
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Recent files' })).toContainText('boom');
});

test('journal Windows : filtre par ID d’événement, par jour et par plage d’heures', async ({ page }) => {
  // L'exemple remonte d'une quinzaine d'heures depuis « maintenant » : l'heure est figée à 10 h pour qu'il
  // s'étende toujours sur deux jours (sinon le filtre par jour n'est pas proposé et le test dépend de l'heure)
  await page.clock.setFixedTime(new Date(2026, 10, 27, 10, 0, 0));
  await page.getByRole('button', { name: /Windows log/ }).click();
  await expect(rows(page).first()).toBeVisible();
  // La barre d'outils tient sur une ligne : le bouton Réglages reste à la hauteur de la recherche
  const search = (await page.getByRole('combobox', { name: 'Search the logs' }).boundingBox())!;
  const settings = (await page.getByRole('button', { name: 'Display settings' }).boundingBox())!;
  expect(Math.abs(settings.y - search.y)).toBeLessThan(12);

  await page.getByRole('button', { name: /Event ID/ }).click();
  const list = page.getByRole('group', { name: 'Event ID' });
  await expect(list.locator('.eventid-row').first()).toContainText('7036');
  await list.locator('.eventid-row', { hasText: '4625' }).locator('input').check();
  await expect(page.locator('.filters')).toContainText('36 / 420 entries');
  await expect(rows(page).first()).toContainText('4625');
  await page.keyboard.press('Escape');

  // Depuis le détail : ne garder que l'ID de l'événement ouvert
  await page.getByRole('button', { name: 'Remove the event ID filter' }).click();
  await page.locator('.chip', { hasText: 'Error' }).click();
  await rows(page).first().click();
  const id = (await page.getByRole('complementary', { name: 'Entry details' }).getByRole('button', { name: /^ID \d+$/ }).innerText()).replace('ID ', '');
  await page.getByRole('complementary', { name: 'Entry details' }).getByRole('button', { name: /^ID \d+$/ }).click();
  await expect(page.getByRole('button', { name: 'Remove the event ID filter' })).toContainText(id);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('.filters')).toContainText('420 entries');

  // Plage d'heures saisie en 24 h, puis « avant » en vidant le début
  await page.getByRole('button', { name: /Days and hours/ }).click();
  const hours = page.getByRole('group', { name: 'Hours (24 h)' });
  await hours.getByLabel('From').fill('8h');
  await hours.getByLabel('To').fill('18:00');
  await hours.getByLabel('To').blur();
  await expect(page.getByRole('button', { name: 'Remove the hour filter' })).toContainText('08:00 → 18:00');
  const between = await page.locator('.filters').innerText();
  expect(between).toMatch(/\d+ \/ 420 entries/);
  await hours.getByLabel('From').fill('');
  await hours.getByLabel('From').blur();
  await expect(page.getByRole('button', { name: 'Remove the hour filter' })).toContainText('before 18:00');

  // Un seul jour : choisir « From » suffit
  const days = page.getByRole('group', { name: 'Days' });
  const first = await days.getByLabel('From').getAttribute('min');
  await days.getByLabel('From').fill(first!);
  await expect(days.getByLabel('To')).toHaveValue(first!);
  await expect(page.getByRole('button', { name: 'Remove the day filter' })).toBeVisible();
});

test('retour à la ligne : défilement continu avec des lignes de hauteurs différentes', async ({ page }) => {
  const N = 20_000;
  const t0 = Date.UTC(2026, 10, 27, 8, 0, 0);
  const lines: string[] = [];
  for (let i = 0; i < N; i++) {
    const ts = new Date(t0 + i * 1000).toISOString().replace('T', ' ').slice(0, 19);
    // Une ligne sur trois est très longue : elle occupe plusieurs lignes à l'écran
    lines.push(ts + ' INFO [api] line #' + i + (i % 3 === 0 ? ' ' + 'lorem ipsum dolor sit amet '.repeat(20) : ''));
  }
  await upload(page, 'wrap.log', lines.join('\n'));
  await expect(rows(page).first()).toBeVisible();
  await page.getByTitle('Show long messages in full').click();
  await expect(page.locator('.tabpane:not([hidden]) .list.wrap')).toBeVisible();
  // Plus de bouton « afficher plus » : seules les lignes visibles sont montées
  await expect(page.getByText(/Show \d+ more/)).toHaveCount(0);
  expect(await rows(page).count()).toBeLessThan(200);
  const heights = await rows(page).evaluateAll((els) => els.slice(0, 6).map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights) * 1.8);

  // Tout en bas : la dernière ligne est atteinte
  const list = page.locator('.tabpane:not([hidden]) .list');
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(async () => {
    await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(rows(page).last()).toContainText('#' + (N - 1));
  }).toPass();

  // Navigation au clavier : la ligne sélectionnée reste visible
  await list.evaluate((el) => { el.scrollTop = 0; });
  await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown');
  const sel = page.locator('.tabpane:not([hidden]) .row.sel');
  await expect(sel).toContainText('#40');
  await expect(sel).toBeInViewport();
});

test('CSV générique : colonnes reconnues et filtrables', async ({ page }) => {
  await upload(page, 'app.csv', [
    'timestamp,level,service,message,duration_ms',
    '2026-11-27T10:00:00Z,INFO,api,"request handled, ok",12',
    '2026-11-27T10:00:01Z,ERROR,db,"connection refused",3000',
    '2026-11-27T10:00:02Z,WARN,api,slow response,812',
  ].join('\n'));
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole('tab', { selected: true })).toContainText('CSV table');
  await page.getByRole('combobox', { name: 'Search the logs' }).fill('duration_ms:>=800');
  await expect(rows(page)).toHaveCount(2);
});

test('suivi en direct : les lignes ajoutées au fichier apparaissent', async ({ page }) => {
  // Fichier du système de fichiers privé du navigateur, inscrit comme fichier récent (voir le test précédent)
  const supported = await page.evaluate(async () => {
    if (!('showOpenFilePicker' in window)) return false;
    const dir = await navigator.storage.getDirectory();
    const handle = await dir.getFileHandle('live.log', { create: true });
    const w = await handle.createWritable();
    await w.write('2026-11-27 10:00:00 INFO [api] start\n2026-11-27 10:00:01 INFO [api] ready\n');
    await w.close();
    const file = await handle.getFile();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('logfern', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('recent')) req.result.createObjectStore('recent', { keyPath: 'key' }); };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('recent', 'readwrite');
        tx.objectStore('recent').put({ key: file.name + '|' + file.size + '|' + file.lastModified, name: file.name, size: file.size, lastModified: file.lastModified, openedAt: Date.now(), handle });
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    return true;
  });
  test.skip(!supported, 'accès aux fichiers non disponible dans ce navigateur');
  await page.reload();
  await page.getByRole('region', { name: 'Recent files' }).getByRole('button', { name: /live\.log/ }).click();
  await expect(rows(page)).toHaveCount(2);

  // Le suivi se règle dans le menu Affichage ; un point sur l'onglet signale qu'il est actif
  await page.getByRole('button', { name: 'Display settings' }).click();
  await page.getByLabel('Follow the file live').check();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tab', { selected: true }).locator('.live-dot')).toBeVisible();
  await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory();
    const handle = await dir.getFileHandle('live.log');
    const w = await handle.createWritable({ keepExistingData: true });
    const size = (await handle.getFile()).size;
    await w.seek(size);
    await w.write('2026-11-27 10:00:05 ERROR [db] connection refused\n');
    await w.close();
  });
  await expect(rows(page)).toHaveCount(3, { timeout: 10_000 });
  await expect(rows(page).last()).toContainText('connection refused');
  await expect(page.getByRole('tab', { selected: true })).toContainText('3 entries');
});

test('aide, visite guidée et graphique d’un champ', async ({ page }) => {
  await page.getByRole('button', { name: /JSON lines/ }).click();
  await expect(rows(page).first()).toBeVisible();
  // Invitation à la visite, proposée une seule fois
  await page.getByRole('button', { name: 'Start the tour' }).click();
  const tour = page.getByRole('dialog');
  await expect(tour).toContainText('Step 1 of 6');
  await page.keyboard.press('ArrowRight');
  await expect(tour).toContainText('Step 2 of 6');
  await page.keyboard.press('Escape');
  await expect(page.getByText(/New here\?/)).toHaveCount(0);

  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Help' })).toContainText('Keyboard shortcuts');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Statistics' }).click();
  await page.getByRole('tab', { name: 'Chart' }).click();
  const chart = page.getByRole('region', { name: 'Chart of a field' });
  await expect(chart.locator('select').first()).toHaveValue('duration');
  await expect(chart.locator('path.chart-line').first()).toBeVisible();
  // Lecture au clavier : la flèche affiche la valeur d'une tranche
  await chart.locator('.chart-box').focus();
  await page.keyboard.press('ArrowRight');
  await expect(chart.locator('.chart-tip')).toBeVisible();
  await chart.getByText('Values as a table').click();
  await expect(chart.locator('tbody tr').first()).toBeVisible();
});

/** Export XML de l'Observateur d'événements, fabriqué : échecs de connexion, service installé, processus, session RDP. */
function windowsXml(): string {
  const ev = (id: number, provider: string, time: string, data: Record<string, string>, userData = false) => {
    const body = userData
      ? '<UserData><EventXML>' + Object.entries(data).map(([k, v]) => '<' + k + '>' + v + '</' + k + '>').join('') + '</EventXML></UserData>'
      : '<EventData>' + Object.entries(data).map(([k, v]) => '<Data Name="' + k + '">' + v + '</Data>').join('') + '</EventData>';
    return '<Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event"><System><Provider Name="' + provider + '"/><EventID>' + id + '</EventID><Level>0</Level>'
      + '<TimeCreated SystemTime="2026-11-27T' + time + '.000Z"/><Channel>Security</Channel><Computer>SRV01</Computer></System>' + body + '</Event>';
  };
  const SEC = 'Microsoft-Windows-Security-Auditing';
  const LSM = 'Microsoft-Windows-TerminalServices-LocalSessionManager';
  const fail = (time: string, user: string) => ev(4625, SEC, time, { TargetUserName: user, IpAddress: '203.0.113.9', Status: '0xC000006D', SubStatus: '0xC000006A', LogonType: '3' });
  return '<?xml version="1.0" encoding="utf-8"?><Events>' + [
    fail('08:00:01', 'alice'), fail('08:00:02', 'alice'), fail('08:00:03', 'bob'),
    ev(7045, 'Service Control Manager', '08:01:00', { ServiceName: 'UpdaterSvc', ImagePath: 'C:\\Temp\\u.exe', ServiceType: 'user mode service', StartType: 'auto start', AccountName: 'LocalSystem' }),
    ev(4688, SEC, '08:02:00', { NewProcessId: '0x1f4', NewProcessName: 'C:\\Windows\\System32\\cmd.exe', ProcessId: '0x64', CommandLine: 'cmd.exe /c build.bat', SubjectUserName: 'alice', TargetUserName: '-' }),
    ev(4688, SEC, '08:02:01', { NewProcessId: '0x2bc', NewProcessName: 'C:\\Windows\\System32\\whoami.exe', ProcessId: '0x1f4', CommandLine: 'whoami /all', SubjectUserName: 'alice', TargetUserName: '-' }),
    ev(4689, SEC, '08:02:02', { ProcessId: '0x2bc', ProcessName: 'C:\\Windows\\System32\\whoami.exe', Status: '0x0' }),
    ev(21, LSM, '09:00:00', { User: 'CORP\\alice', SessionID: '2', Address: '198.51.100.4' }, true),
    ev(23, LSM, '09:45:00', { User: 'CORP\\alice', SessionID: '2' }, true),
  ].join('') + '</Events>';
}

test('Windows : résumé de sécurité, arbre des processus et sessions Bureau à distance', async ({ page }) => {
  await upload(page, 'events.xml', windowsXml());
  await expect(rows(page)).toHaveCount(9);
  await page.getByRole('button', { name: 'Statistics' }).click();
  const stats = page.getByRole('complementary', { name: 'Statistics' });
  await expect(stats.getByRole('tab')).toHaveText(['Overview', 'Compare', 'Sessions', 'Security', 'Processes']);

  // Sécurité : échecs par compte, puis filtre en un clic
  await stats.getByRole('tab', { name: 'Security' }).click();
  const failures = stats.getByRole('region', { name: 'Failed logons' });
  await expect(failures).toContainText('3 failed logons');
  await expect(failures.locator('.bar').first()).toContainText('alice');
  await expect(failures).toContainText('wrong password');
  await expect(stats.getByRole('region', { name: 'Services and tasks installed' })).toContainText('UpdaterSvc');
  await failures.locator('.bar', { hasText: 'alice' }).first().click();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('.filters')).toContainText('Event ID 4625');

  // Processus : whoami sous cmd ; un clic montre l'événement dans son contexte
  await stats.getByRole('tab', { name: 'Processes' }).click();
  const nodes = stats.locator('.pnode');
  await expect(nodes).toHaveCount(2);
  await expect(nodes.first()).toContainText('cmd.exe');
  await expect(nodes.nth(1)).toContainText('whoami /all');
  await stats.getByRole('button', { name: 'Collapse cmd.exe' }).click();
  await expect(nodes).toHaveCount(1);
  await stats.getByRole('searchbox').fill('whoami');
  await expect(nodes).toHaveCount(2);

  // Sessions Bureau à distance : 45 minutes, fermée ; l'onglet choisi est mémorisé
  await stats.getByRole('tab', { name: 'Sessions' }).click();
  const rdp = stats.getByRole('region', { name: 'Remote Desktop sessions' });
  await expect(rdp.locator('.session')).toContainText(['CORP\\alice']);
  await expect(rdp.locator('.session')).toContainText(['from 198.51.100.4']);
  await expect(rdp.locator('.session')).toContainText(['45 min']);
  await rdp.locator('.session').click();
  await expect(page.locator('.row.ctx-target')).toContainText('21');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(stats.getByRole('tab', { selected: true })).toHaveText('Sessions');
});

test('repères sur la frise : rafale d’erreurs et ligne épinglée', async ({ page }) => {
  await upload(page, 'burst.log', burstLog());
  await expect(rows(page).first()).toBeVisible();
  const marks = page.getByRole('group', { name: 'Markers on the timeline' });
  const burst = marks.getByRole('button', { name: /Error burst: 30 errors/ });
  await expect(burst).toBeVisible();

  // Épingler une ligne ajoute son repère ; un clic dessus y ramène, même si un filtre la masque
  await rows(page).nth(3).click();
  await page.keyboard.press('b');
  const pin = marks.getByRole('button', { name: /Pinned line 4/ });
  await expect(pin).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Search the logs' }).fill('status:500');
  await expect(page.locator('.filters')).toContainText('30 / 150 entries');
  await pin.click();
  await expect(page.locator('.row.ctx-target')).toHaveCount(1);
  await expect(page.getByRole('complementary', { name: 'Entry details' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to results' }).click();

  // Un clic sur la rafale zoome sur sa période
  await burst.click();
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toBeVisible();
  await expect(page.locator('.filters')).toContainText('Period');
});

test('rapport imprimable : visible seulement à l’impression, avec la frise', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { (window as unknown as { printed: number }).printed = ((window as unknown as { printed?: number }).printed ?? 0) + 1; }; });
  await page.reload();
  await upload(page, 'burst.log', burstLog());
  await expect(rows(page).first()).toBeVisible();
  await page.getByTitle('Detected issues and suggested fixes').click();
  await page.getByRole('button', { name: 'Print / PDF' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed?: number }).printed)).toBe(1);

  const report = page.locator('.print-report');
  await expect(report).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(report).toBeVisible();
  await expect(page.locator('.viewer')).toBeHidden();
  await expect(report.getByRole('heading', { level: 1 })).toHaveText('logfern report — burst.log');
  await expect(report).toContainText('Error bursts (1)');
  await expect(report).toContainText('Detected issues');
  // Frise : légende nommée avec les totaux, et des barres pour chaque série présente
  await expect(report.locator('.print-legend')).toContainText('Errors · 30');
  await expect(report.locator('.print-legend')).toContainText('Other levels · 120');
  expect(await report.locator('svg rect').count()).toBeGreaterThan(30);
  // Le rapport est sur fond clair même en thème sombre
  expect(await report.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(report).toHaveCount(0);
});

test('coller un journal sur l’accueil, puis règle personnelle appliquée au fichier suivant', async ({ page }) => {
  const text = '2026-11-27T10:00:00Z INFO [batch] nightly export skipped: quota reached\n2026-11-27T10:00:01Z INFO [batch] done\n';
  await page.evaluate((pasted) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', pasted);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, text);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole('tab', { selected: true })).toContainText('pasted.log');

  // Règle créée à la main : le fichier ouvert est aussitôt réévalué
  await page.getByTitle('Detected issues and suggested fixes').click();
  const panel = page.getByRole('complementary', { name: 'Detected issues' });
  await panel.getByRole('button', { name: 'Add a rule' }).click();
  await panel.getByLabel('Title').fill('Nightly quota reached');
  await panel.getByLabel('Text found in the line').fill('quota reached');
  await panel.getByLabel('What to check, one step per line').fill('Raise the quota');
  await panel.getByRole('button', { name: 'Save the rule' }).click();
  await expect(panel.locator('.issue')).toContainText(['Nightly quota reached']);
  await expect(rows(page).first().locator('.diag-mark')).toHaveCount(1);

  // Un fichier ouvert ensuite est diagnostiqué par le worker, qui reçoit la règle
  await upload(page, 'next.log', text + text);
  await expect(page.getByRole('tab', { selected: true })).toContainText('next.log');
  await expect(rows(page)).toHaveCount(4);
  await page.getByTitle('Detected issues and suggested fixes').click();
  await expect(page.getByRole('complementary', { name: 'Detected issues' }).locator('.issue')).toContainText(['2 occurrences']);
});
