import { expect, test, type Page } from '@playwright/test';

const rows = (page: Page) => page.locator('.tabpane:not([hidden]) .row:not(.head)');

/** Journal texte de `n` lignes, une par seconde, avec une erreur toutes les 50 lignes. */
function bigLog(n: number): string {
  const out: string[] = [];
  const t0 = Date.UTC(2026, 10, 27, 8, 0, 0);
  for (let i = 0; i < n; i++) {
    const ts = new Date(t0 + i * 1000).toISOString().replace('T', ' ').slice(0, 19);
    out.push(ts + (i % 50 === 0 ? ' ERROR [db] Failed to connect to postgres:5432: connection refused #' : ' INFO [api] request handled #') + i);
  }
  return out.join('\n');
}

const upload = (page: Page, files: { name: string; text: string }[]) =>
  page.locator('input[type=file]').first().setInputFiles(files.map((f) => ({ name: f.name, mimeType: 'text/plain', buffer: Buffer.from(f.text) })));

test.beforeEach(async ({ page }) => {
  // Aucune erreur de script ni violation de la politique de sécurité ne doit apparaître
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  (page as Page & { problems: string[] }).problems = problems;
  await page.goto('./');
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { problems: string[] }).problems).toEqual([]);
});

test('accueil : langue, thème et préférences mémorisées', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toContainText('finally readable');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('enfin lisibles');
  await page.getByRole('button', { name: 'Passer en mode clair' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // Au rechargement, le thème est posé avant le premier rendu (boot.js) et la langue est conservée
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page).toHaveTitle('logfern — lecteur de logs');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('enfin lisibles');
});

test('exemple : filtres, détail, diagnostic et contexte', async ({ page }) => {
  await page.getByRole('button', { name: /Application log/ }).click();
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByRole('tab', { selected: true })).toContainText('sample-text.log');

  await page.locator('.chip', { hasText: 'Error' }).click();
  await expect(rows(page).first()).toHaveClass(/r-error/);
  await rows(page).first().click();
  const detail = page.getByRole('complementary', { name: 'Entry details' });
  await expect(detail).toBeVisible();
  // Diagnostic replié par défaut, dépliable
  const fold = detail.locator('.diag-fold');
  await expect(fold).not.toHaveAttribute('open', '');
  await fold.locator('summary').click();
  await expect(detail.getByText('What to check').first()).toBeVisible();

  await detail.getByRole('button', { name: /Show context/ }).click();
  await expect(page.getByText(/neighbouring entries/)).toBeVisible();
  await page.getByRole('button', { name: 'Back to results' }).click();

  await page.getByLabel('Search the logs').fill('postgres -refused');
  await expect(page.locator('.pill', { hasText: 'postgres' })).toBeVisible();
});

test('gros fichier : analyse dans le worker, défilement continu et navigation clavier', async ({ page }) => {
  const N = 60_000;
  await upload(page, [{ name: 'big.log', text: bigLog(N) }]);
  await expect(page.getByRole('tab', { selected: true })).toContainText('60,000 entries');
  // Défilement virtuel : seules quelques dizaines de lignes sont montées
  const mounted = await rows(page).count();
  expect(mounted).toBeGreaterThan(10);
  expect(mounted).toBeLessThan(200);

  // Aller tout en bas : la dernière ligne s'affiche sans bouton « afficher plus »
  await page.locator('.tabpane:not([hidden]) .list').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(rows(page).last()).toContainText('#' + (N - 1));
  expect(await rows(page).count()).toBeLessThan(200);

  // Clavier : la sélection suit et reste visible
  await page.locator('.tabpane:not([hidden]) .list').evaluate((el) => { el.scrollTop = 0; });
  await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowDown');
  const sel = page.locator('.tabpane:not([hidden]) .row.sel');
  await expect(sel).toContainText('#60');
  await expect(sel).toBeInViewport();

  // Le diagnostic arrive du worker
  await page.getByTitle('Detected issues and suggested fixes').click();
  await expect(page.locator('.issue', { hasText: 'Database connection problems' })).toBeVisible();
});

test('plusieurs fichiers : onglets, vue fusionnée et état conservé', async ({ page }) => {
  await upload(page, [
    { name: 'a.log', text: '2026-11-27 10:00:00 ERROR boom\n2026-11-27 10:00:02 INFO ok' },
    { name: 'b.log', text: '2026-11-27 10:00:01 WARN slow\n2026-11-27 10:00:03 INFO ok\n2026-11-27 10:00:04 INFO ok' },
  ]);
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(rows(page)).toHaveCount(3);
  await page.locator('.tabpane:not([hidden]) .chip', { hasText: 'Warning' }).click();
  await expect(rows(page)).toHaveCount(1);

  await page.getByRole('tab', { name: /a\.log/ }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('tab', { name: /All files/ }).click();
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).locator('.c-f')).toHaveText(['a.log', 'b.log', 'a.log', 'b.log', 'b.log']);

  await page.getByRole('tab', { name: /b\.log/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Close b.log' }).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
});

test('statistiques, épingles et réglages d’affichage', async ({ page }) => {
  await page.getByRole('button', { name: /Nginx access/ }).click();
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole('button', { name: 'Statistics' }).click();
  const stats = page.getByRole('complementary', { name: 'Statistics' });
  await stats.locator('section[aria-label="status"] .bar', { has: page.locator('.bar-label', { hasText: /^404$/ }) }).click();
  await expect(page.getByLabel('Search the logs')).toHaveValue('status:="404"');
  await expect(rows(page).first()).toContainText('→ 404');

  await page.keyboard.press('Escape');
  await rows(page).first().click();
  await page.keyboard.press('b');
  await expect(page.locator('.pin-mark')).toHaveCount(1);

  await page.getByRole('button', { name: 'Display settings' }).click();
  await page.getByRole('button', { name: 'Spacious' }).click();
  await page.getByLabel('Gap since the previous line').check();
  await expect(page.locator('.tabpane:not([hidden]) .row.head .c-d')).toBeVisible();
});

test('hors ligne : l’application se recharge sans réseau', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Laisse le service worker finir sa mise en cache et prendre le contrôle de la page
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('finally readable');
  await page.getByRole('button', { name: /Syslog/ }).click();
  await expect(rows(page).first()).toBeVisible();
  await context.setOffline(false);
  // Hors ligne, le navigateur peut journaliser des échecs réseau attendus
  (page as Page & { problems: string[] }).problems.length = 0;
});

test('la politique de sécurité bloque tout envoi réseau depuis la page', async ({ page }) => {
  const blocked = await page.evaluate(async () => {
    try { await fetch('https://example.com/', { mode: 'no-cors' }); return false; } catch { return true; }
  });
  expect(blocked).toBe(true);
  // La tentative ci-dessus laisse une erreur de console attendue
  (page as Page & { problems: string[] }).problems.length = 0;
});
