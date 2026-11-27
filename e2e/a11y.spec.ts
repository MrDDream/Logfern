import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Contrôle d'accessibilité automatique (axe) sur les écrans principaux, dans les deux thèmes.
// Il ne remplace pas un test manuel, mais attrape contrastes insuffisants, noms manquants et rôles incorrects.

async function check(page: Page, what: string, found: string[]) {
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const v of res.violations) found.push(what + ' : ' + v.id + ' (' + v.impact + ') × ' + v.nodes.length + ' — ' + v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | '));
}

for (const theme of ['dark', 'light'] as const) {
  test('accessibilité, thème ' + theme, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem('logfern.ui', JSON.stringify({ theme: th, lang: 'en' })), theme);
    const found: string[] = [];
    await page.goto('./');
    await page.getByRole('heading', { level: 1 }).waitFor();
    await check(page, 'accueil', found);

    await page.getByRole('button', { name: /Windows log/ }).click();
    await page.locator('.row:not(.head)').first().waitFor();
    await check(page, 'lecteur', found);

    await page.locator('.row.r-warn, .row.r-error').first().click();
    await page.locator('.diag-fold summary').click();
    await check(page, 'détail', found);

    await page.getByTitle('Detected issues and suggested fixes').click();
    await page.locator('.issue').first().click();
    await check(page, 'diagnostic', found);

    await page.getByRole('button', { name: 'Statistics' }).click();
    await page.locator('.bar').first().waitFor();
    await check(page, 'statistiques', found);
    expect(found).toEqual([]);
  });
}
