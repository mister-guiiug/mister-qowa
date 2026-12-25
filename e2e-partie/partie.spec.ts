import {
  test as base,
  expect,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';

/**
 * Une partie jouée par l'interface, comme à table : l'hôte et chaque joueur ont
 * leur navigateur, donc leur compte invité. Les Security Rules sont les vraies.
 * Quiz de démonstration : Q1 « Canberra », Q2 « Vrai ».
 */
type Partie = {
  hote: Page;
  rejoindre: (pseudo: string) => Promise<Page>;
};

const bouton = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** Remplace le verrou d'écran du navigateur par un compteur lisible. */
function compterLesVerrous() {
  const g = globalThis as { verrous?: number };
  g.verrous = 0;
  Object.defineProperty(navigator, 'wakeLock', {
    value: {
      request: () => {
        g.verrous! += 1;
        return Promise.resolve({
          released: false,
          release: () => {
            g.verrous! -= 1;
            return Promise.resolve();
          },
        });
      },
    },
  });
}

const ecranAllume = (page: Page) =>
  expect.poll(() =>
    page.evaluate(() => (globalThis as { verrous?: number }).verrous! > 0)
  );

/** Couleur et forme d'une réponse, telles qu'affichées. */
const aspect = (reponse: Locator) =>
  reponse.evaluate(el => {
    const style = el.ownerDocument.defaultView!.getComputedStyle(el);
    return [
      style.backgroundColor,
      style.color,
      el.querySelector('svg')?.innerHTML,
    ];
  });

const test = base.extend<{ partie: Partie }>({
  partie: async ({ browser, contextOptions }, jouer) => {
    const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
    const ouvrir = async () => {
      const context = await browser.newContext(contextOptions);
      contexts.push(context);
      await context.addInitScript(compterLesVerrous);
      return context.newPage();
    };

    const hote = await ouvrir();
    await hote.goto('/#/create');
    await bouton(hote, 'Lancer').click();
    await expect(hote).toHaveURL(/#\/host\//);
    // Lu à l'écran, comme le ferait un joueur.
    const affiche = hote.getByText(/^\d{4}\s?\d{4}$/);
    await expect(affiche).toBeVisible();
    const pin = (await affiche.innerText()).replace(/\D/g, '');

    await jouer({
      hote,
      rejoindre: async pseudo => {
        const joueur = await ouvrir();
        await joueur.goto(`/#/join?pin=${pin}`);
        await joueur.getByLabel('Ton pseudo').fill(pseudo);
        await bouton(joueur, 'Entrer dans la partie').click();
        await expect(joueur.getByText(`Bienvenue ${pseudo} !`)).toBeVisible();
        await expect(
          hote.getByRole('button', { name: `Exclure ${pseudo}` })
        ).toBeVisible();
        return joueur;
      },
    });
    await Promise.all(contexts.map(c => c.close()));
  },
});

/** Ce que le SERVEUR sait du joueur, lu en administrateur sur l'émulateur. */
async function ficheServeur(hote: Page, pseudo: string) {
  const sid = hote.url().split('/host/')[1];
  const reponse = await fetch(
    `http://127.0.0.1:9000/sessions/${sid}/players.json?ns=demo-mister-qowa-default-rtdb`,
    { headers: { Authorization: 'Bearer owner' } }
  );
  const joueurs = (await reponse.json()) as Record<
    string,
    { pseudo: string; lastSeen?: number }
  > | null;
  return Object.values(joueurs ?? {}).find(j => j.pseudo === pseudo);
}

/** Coupe le réseau et attend que le serveur ait constaté le départ. */
async function couper(hote: Page, joueur: Page, pseudo: string) {
  await joueur.context().setOffline(true);
  await expect
    .poll(async () => {
      const fiche = await ficheServeur(hote, pseudo);
      return !fiche || fiche.lastSeen !== undefined;
    })
    .toBe(true);
}

test('du salon au podium, puis la revanche', async ({ partie }) => {
  const { hote, rejoindre } = partie;
  const alice = await rejoindre('Alice');
  const bob = await rejoindre('Bob');
  await expect(hote.getByText('2 joueurs connectés')).toBeVisible();

  await bouton(hote, 'Démarrer la partie').click();
  // L'hôte montre les réponses telles que les joueurs les voient.
  for (const ville of ['Sydney', 'Canberra', 'Melbourne', 'Perth']) {
    const surHote = hote.getByRole('listitem').filter({ hasText: ville });
    await expect(surHote).toBeVisible();
    expect(await aspect(surHote)).toEqual(await aspect(bouton(alice, ville)));
  }
  for (const page of [hote, alice, bob]) await ecranAllume(page).toBe(true);

  // Tout le monde a répondu : la question se clôt sans l'hôte ni le chrono.
  await bouton(alice, 'Canberra').click();
  await expect(alice.getByText(/Réponse envoyée/)).toBeVisible();
  await bouton(bob, 'Sydney').click();
  await expect(hote.getByRole('heading', { name: 'Classement' })).toBeVisible({
    timeout: 5_000,
  });
  await expect(hote.getByRole('img', { name: 'Bonne réponse' })).toHaveCount(1);

  await expect(alice.getByText('Bonne réponse !')).toBeVisible();
  await expect(alice.getByText(/^Tu es 1er · [1-9]\d* pts$/)).toBeVisible();
  await expect(bob.getByText('Raté !')).toBeVisible();
  await expect(bob.getByText('Tu es 2e · 0 pts')).toBeVisible();

  await bouton(hote, 'Question suivante').click();
  await expect(alice.getByText('Question 2/5')).toBeVisible();
  await bouton(alice, 'Vrai').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();
  await bouton(hote, 'Clore maintenant').click();
  await expect(bob.getByText('Pas de réponse')).toBeVisible();

  await bouton(hote, 'Terminer & podium').click();
  await expect(hote.getByRole('heading', { name: /Podium/ })).toBeVisible();
  await expect(alice.getByText('Tu finis 1er ! 🎉')).toBeVisible();
  await expect(bob.getByText('Tu finis 2e ! 🎉')).toBeVisible();
  for (const page of [hote, alice, bob]) await ecranAllume(page).toBe(false);

  // La revanche rend une partie neuve, avec les mêmes joueurs.
  await bouton(hote, 'Rejouer avec les mêmes').click();
  await expect(hote.getByText('2 joueurs connectés')).toBeVisible();
  await expect(bob.getByText('Bienvenue Bob !')).toBeVisible();
  await bouton(hote, 'Démarrer la partie').click();
  await bouton(bob, 'Canberra').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();
  await bouton(hote, 'Clore maintenant').click();
  await expect(bob.getByText(/^Tu es 1er · /)).toBeVisible();
  await bouton(hote, 'Terminer & podium').click();

  // L'archive part après le podium, sans que l'écran l'attende.
  await expect(hote.getByRole('heading', { name: /Podium/ })).toBeVisible();
  await expect(async () => {
    await hote.goto('/#/history');
    await hote.reload();
    await expect(hote.getByText(/ · 2 joueurs$/).first()).toBeVisible({
      timeout: 2_000,
    });
  }).toPass();
});

test('un joueur coupé du réseau garde sa place et revient', async ({
  partie,
}) => {
  const { hote, rejoindre } = partie;
  const alice = await rejoindre('Alice');
  const bob = await rejoindre('Bob');

  // Au salon : retiré tant qu'il est absent, réinscrit à son retour.
  const pastille = hote.getByRole('button', { name: 'Exclure Alice' });
  await couper(hote, alice, 'Alice');
  await expect(pastille).toBeHidden();
  await alice.context().setOffline(false);
  await expect(pastille).toBeVisible();

  // Revenue, elle suit la partie : son score et le classement lui parviennent.
  await bouton(hote, 'Démarrer la partie').click();
  await bouton(alice, 'Canberra').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();
  await bouton(hote, 'Clore maintenant').click();
  await expect(alice.getByText(/^Tu es 1er · [1-9]\d* pts$/)).toBeVisible();

  // En jeu : sa réponse, son nom et son score survivent à la coupure.
  await bouton(hote, 'Question suivante').click();
  await bouton(alice, 'Vrai').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();
  await couper(hote, alice, 'Alice');
  await bouton(hote, 'Clore maintenant').click();
  await expect(hote.getByRole('listitem').getByText('Alice')).toBeVisible();

  // De retour après un rechargement, elle joue la question suivante.
  await alice.context().setOffline(false);
  await alice.reload();
  await expect(alice.getByText(/^Tu es 1er · [1-9]\d* pts$/)).toBeVisible();
  await bouton(hote, 'Question suivante').click();
  await bouton(alice, '6').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();

  // Bob s'en va sans répondre : on ne l'attend pas.
  await couper(hote, bob, 'Bob');
  await expect(hote.getByRole('heading', { name: 'Classement' })).toBeVisible({
    timeout: 5_000,
  });
});

test('la pause ne coûte ni points ni question', async ({ partie }) => {
  const { hote, rejoindre } = partie;
  const alice = await rejoindre('Alice');
  await rejoindre('Bob'); // ne répond pas : la question reste ouverte
  const enPause = alice.getByText('⏸ Pause');

  await bouton(hote, 'Démarrer la partie').click();
  await expect(alice.getByText('Question 1/5')).toBeVisible();
  await bouton(hote, 'Pause').click();
  await expect(enPause).toBeVisible();
  await expect(bouton(alice, 'Canberra')).toBeDisabled();
  // Le temps mesuré est ici le sujet : 6 s de pause sur une question de 20 s.
  // Comptées, elles plafonneraient le score à 850.
  await hote.waitForTimeout(6_000);
  await bouton(hote, 'Reprendre').click();
  await bouton(alice, 'Canberra').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();

  // Close EN PAUSE : la question suivante doit démarrer débloquée.
  await bouton(hote, 'Pause').click();
  await expect(enPause).toBeVisible();
  await bouton(hote, 'Clore maintenant').click();
  const rang = alice.getByText(/^Tu es 1er · \d+ pts$/);
  await expect(rang).toBeVisible();
  const points = Number(/(\d+) pts/.exec(await rang.innerText())?.[1]);
  expect(points).toBeGreaterThan(850);

  await bouton(hote, 'Question suivante').click();
  await bouton(alice, 'Vrai').click();
  await expect(hote.getByText('1/2 ont répondu')).toBeVisible();
});
