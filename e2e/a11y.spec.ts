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

    // Épingler la ligne ouverte ajoute un repère sur la frise ; la bannière de nouveautés est aussi contrôlée
    await page.keyboard.press('b');
    await page.getByRole('group', { name: 'Markers on the timeline' }).waitFor();

    await page.getByRole('button', { name: 'Statistics' }).click();
    await page.locator('.bar').first().waitFor();
    await check(page, 'statistiques', found);
    // Chaque onglet des statistiques (l'exemple Windows a des sessions et un résumé de sécurité)
    const tabs = page.getByRole('complementary', { name: 'Statistics' }).getByRole('tab');
    for (let i = 1; i < await tabs.count(); i++) {
      await tabs.nth(i).click();
      await check(page, 'statistiques · ' + (await tabs.nth(i).textContent()), found);
    }

    await page.getByTitle('Detected issues and suggested fixes').click();
    await page.getByRole('button', { name: 'Add a rule' }).click();
    await page.getByLabel('Title').fill('My rule');
    await page.getByRole('button', { name: 'Save the rule' }).click();
    await check(page, 'règle personnelle (erreur de saisie)', found);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Saved filters and highlights' }).click();
    await check(page, 'filtres et réglages', found);
    await page.keyboard.press('Escape');
    await page.keyboard.press('?');
    await page.getByRole('button', { name: 'What’s new', exact: true }).click();
    await check(page, 'nouveautés', found);
    expect(found).toEqual([]);
  });
}
