import { test, type Page } from '@playwright/test';

// Captures d'écran des README : `npm run screenshots` (écrit dans docs/screenshots/).
test.skip(!process.env.SCREENSHOTS, 'lancé seulement avec SCREENSHOTS=1');

const shot = (page: Page, name: string) => page.screenshot({ path: 'docs/screenshots/' + name + '.png' });

for (const theme of ['dark', 'light'] as const) {
  test('captures ' + theme, async ({ page }) => {
    await page.addInitScript((th) => { localStorage.setItem('logfern.ui', JSON.stringify({ theme: th, lang: 'en' })); localStorage.setItem('logfern.tour', 'done'); localStorage.setItem('logfern.seen', '99.0.0'); }, theme);
    await page.goto('./');
    await page.getByRole('heading', { level: 1 }).waitFor();
    await shot(page, 'home-' + theme);

    await page.getByRole('button', { name: /Application log/ }).click();
    await page.locator('.row:not(.head)').first().waitFor();
    await page.locator('.row.r-error').first().click();
    await page.locator('.diag-fold summary').click();
    await shot(page, 'viewer-' + theme);

    await page.getByTitle('Detected issues and suggested fixes').click();
    await page.locator('.issue').first().click();
    await shot(page, 'diagnosis-' + theme);
  });
}
