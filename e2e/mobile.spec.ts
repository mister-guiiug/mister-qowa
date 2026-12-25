import { test, expect, type Page } from '@playwright/test';

/**
 * AUCUN ÉCRAN N'EST PLUS LARGE QUE LE TÉLÉPHONE.
 *
 * L'en-tête de « Quiz » faisait 415 px sur un écran de 360 : toute la page
 * glissait de côté. 320 px est le plancher de WCAG 1.4.10 (reflow), et
 * l'allemand la langue aux libellés les plus longs. Un bouton dont le texte
 * dépasse n'élargit pas forcément la page : on le mesure à part.
 */
test.use({ viewport: { width: 320, height: 568 } });

const ECRANS = [
  '/',
  '/create',
  '/create/new',
  '/create/text',
  '/create/ai',
  '/join',
  '/solo',
  '/account',
];

async function debordements(page: Page) {
  return page.evaluate(() => {
    const trop = [...document.querySelectorAll('main button')]
      .filter(b => b.scrollWidth > b.clientWidth + 1)
      .map(b => `bouton « ${b.textContent?.trim()} »`);
    const { scrollWidth } = document.documentElement;
    if (scrollWidth > innerWidth) trop.push(`page de ${scrollWidth} px`);
    return trop;
  });
}

for (const lang of ['fr', 'de']) {
  test(`aucun débordement à 320 px (${lang}) @critical`, async ({ page }) => {
    await page.addInitScript(l => {
      localStorage.setItem(
        'mister-qowa:lang',
        JSON.stringify({ state: { lang: l }, version: 1 })
      );
    }, lang);
    for (const ecran of ECRANS) {
      await page.goto(`/#${ecran}`);
      await expect(page.locator('main h1')).toBeVisible();
      expect(await debordements(page), ecran).toEqual([]);
    }
  });
}
