import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Largeur téléphone : mise en page sur deux niveaux, détail en feuille, rien qui déborde.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('mobile : accueil, liste et détail utilisables', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Pas de défilement horizontal sur l'accueil
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: /Windows log/ }).click();
  const row = page.locator('.row:not(.head)').first();
  await expect(row).toBeVisible();
  // L'ouverture ramène en haut de page, et la liste ne déborde pas
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // L'heure et le niveau ne se chevauchent pas ; le message est sur sa propre ligne
  const time = (await row.locator('.c-t').boundingBox())!;
  const level = (await row.locator('.lv').boundingBox())!;
  const msg = (await row.locator('.c-m').boundingBox())!;
  expect(time.x + time.width).toBeLessThanOrEqual(level.x);
  expect(msg.y).toBeGreaterThanOrEqual(time.y + time.height - 1);

  await row.click();
  const detail = page.getByRole('complementary', { name: 'Entry details' });
  await expect(detail).toBeVisible();
  const box = (await detail.boundingBox())!;
  expect(box.width).toBeGreaterThan(380);
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(res.violations.map((v) => v.id + ' — ' + v.nodes[0].target.join(' '))).toEqual([]);
  await detail.getByRole('button', { name: 'Close (Esc)' }).click();
  await expect(detail).toBeHidden();
});
