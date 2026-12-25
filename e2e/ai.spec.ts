import { test, expect } from '@playwright/test';

// Couvre le rendu de l'écran IA et ses validations LOCALES (aucun appel réseau :
// la génération échoue avant le fetch tant que sujet/clé manquent).
test('écran de génération IA : rendu et garde-fous @critical', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Héberger un quiz/ }).click();
  await page.getByRole('button', { name: /Générer un quiz par IA/ }).click();

  await expect(
    page.getByRole('heading', { name: /Générer par IA/ })
  ).toBeVisible();

  // Sélecteur de fournisseur (BYOK).
  await expect(
    page.getByRole('button', { name: 'Google Gemini' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Anthropic Claude' })
  ).toBeVisible();

  // Générer sans sujet → erreur, pas de navigation.
  await page.getByRole('button', { name: /Générer le quiz/ }).click();
  await expect(page.getByText(/Indique un sujet/)).toBeVisible();

  // Sujet renseigné mais pas de clé → erreur dédiée.
  await page.getByLabel('Sujet du quiz').fill('Les volcans');
  await page.getByRole('button', { name: /Générer le quiz/ }).click();
  await expect(page.getByText(/Renseigne ta clé API/)).toBeVisible();
});

// Mode démo : génération 100 % locale (sans clé) → aperçu → ouverture éditeur.
test("mode démo IA : aperçu puis ouverture dans l'éditeur @critical", async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Héberger un quiz/ }).click();
  await page.getByRole('button', { name: /Générer un quiz par IA/ }).click();

  await page.getByLabel('Sujet du quiz').fill('Volcans');
  await page.getByRole('button', { name: /Essayer en mode démo/ }).click();

  // Écran d'aperçu : titre honnête + action d'ouverture.
  await expect(page.getByRole('heading', { name: /Démo — / })).toBeVisible();
  await page.getByRole('button', { name: /Ouvrir dans l’éditeur/ }).click();

  // L'éditeur s'ouvre sur le brouillon démo.
  await expect(
    page.getByRole('heading', { name: 'Nouveau quiz' })
  ).toBeVisible();
  await expect(page.getByPlaceholder('Titre du quiz')).toHaveValue(/Démo — /);
});

// Le modèle : une liste, et une saisie manuelle pour tout ce qu'elle ignore.
test('choix du modèle IA : liste, saisie manuelle, mémoire @critical', async ({
  page,
}) => {
  await page.goto('/#/create/ai');
  const liste = page.getByRole('combobox', { name: 'Modèle' });
  const saisie = page.getByRole('textbox', { name: 'Nom du modèle' });
  await expect(liste.locator('option:checked')).toHaveText(/\(par défaut\)$/);
  await expect(saisie).toHaveCount(0);

  await liste.selectOption('gemini-3.8-flash');
  await expect(
    page.getByText(/Modèle utilisé : gemini-3\.8-flash/)
  ).toBeVisible();

  // La saisie part du modèle courant ; un nom connu ne referme pas le champ.
  await liste.selectOption({ label: 'Autre modèle…' });
  await expect(saisie).toHaveValue('gemini-3.8-flash');
  await saisie.fill('mon-modele');
  await expect(page.getByText(/Modèle utilisé : mon-modele/)).toBeVisible();

  // Un nom hors liste survit au rechargement, et à l'autre fournisseur.
  await page.reload();
  await expect(saisie).toHaveValue('mon-modele');
  await page.getByRole('button', { name: 'Anthropic Claude' }).click();
  await expect(saisie).toHaveCount(0);
  await expect(liste).toHaveValue('claude-haiku-5-5');
  await page.getByRole('button', { name: 'Google Gemini' }).click();
  await expect(saisie).toHaveValue('mon-modele');

  // Revenir au défaut l'efface.
  await liste.selectOption({ index: 0 });
  await page.reload();
  await expect(saisie).toHaveCount(0);
  await expect(liste.locator('option:checked')).toHaveText(/\(par défaut\)$/);
});
