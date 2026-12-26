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
  pin: string;
  rejoindre: (pseudo: string, equipe?: string) => Promise<Page>;
  /** Un navigateur de plus, donc un autre compte, sans rien y faire. */
  ouvrir: () => Promise<Page>;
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

/** Importe un quiz par le bouton « Importer », comme depuis un fichier reçu. */
async function importer(page: Page, quiz: object) {
  await page.locator('input[type=file]').setInputFiles({
    name: 'quiz.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(quiz)),
  });
  await expect(page.getByRole('heading', { name: 'Mes quiz' })).toBeVisible();
}

const test = base.extend<{
  modes: string[];
  quiz: object | undefined;
  partie: Partie;
}>({
  /** Cases à cocher avant de lancer le quiz ; aucune pour une partie ordinaire. */
  modes: [[], { option: true }],
  /** Quiz à importer et lancer ; à défaut, celui de démonstration. */
  quiz: [undefined, { option: true }],
  partie: async ({ browser, contextOptions, modes, quiz }, jouer) => {
    const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
    const ouvrir = async () => {
      const context = await browser.newContext(contextOptions);
      contexts.push(context);
      await context.addInitScript(compterLesVerrous);
      return context.newPage();
    };

    const hote = await ouvrir();
    await hote.goto('/#/create');
    for (const mode of modes)
      await hote.getByLabel(mode, { exact: true }).check();
    if (quiz) await importer(hote, quiz);
    // « Mes quiz » vient avant celui de démonstration.
    await bouton(hote, 'Lancer').first().click();
    await expect(hote).toHaveURL(/#\/host\//);
    // Lu à l'écran, comme le ferait un joueur.
    const affiche = hote.getByText(/^\d{4}\s?\d{4}$/);
    await expect(affiche).toBeVisible();
    const pin = (await affiche.innerText()).replace(/\D/g, '');

    await jouer({
      hote,
      pin,
      ouvrir,
      rejoindre: async (pseudo, equipe) => {
        const joueur = await ouvrir();
        await joueur.goto(`/#/join?pin=${pin}`);
        await joueur.getByLabel('Ton pseudo').fill(pseudo);
        await bouton(joueur, 'Entrer dans la partie').click();
        if (equipe) await bouton(joueur, equipe).click();
        // Inscrit au serveur : l'accueil au salon, un retardataire ne le voit pas.
        await expect(joueur).toHaveURL(/#\/play\//);
        await expect.poll(() => ficheServeur(hote, pseudo)).toBeTruthy();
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
  const [uid, fiche] =
    Object.entries(joueurs ?? {}).find(([, j]) => j.pseudo === pseudo) ?? [];
  return fiche && { uid, ...fiche };
}

/** Écrit dans la partie en administrateur, pour des contenus hors norme. */
async function ecrireServeur(hote: Page, chemin: string, valeur: object) {
  const sid = hote.url().split('/host/')[1];
  const reponse = await fetch(
    `http://127.0.0.1:9000/sessions/${sid}/${chemin}.json?ns=demo-mister-qowa-default-rtdb`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner' },
      body: JSON.stringify(valeur),
    }
  );
  expect(reponse.ok).toBe(true);
}

/** Ouvre l'écran projeté comme l'hôte le fait, depuis un ordinateur. */
async function projeter(hote: Page) {
  await hote.setViewportSize({ width: 1280, height: 800 });
  const [ecran] = await Promise.all([
    hote.waitForEvent('popup'),
    bouton(hote, 'Écran projeté').click(),
  ]);
  await ecran.setViewportSize({ width: 1920, height: 1080 });
  return ecran;
}

const toutTient = (ecran: Page) =>
  expect
    .poll(() =>
      ecran
        .locator('html')
        .evaluate(
          el =>
            el.scrollWidth <= el.clientWidth &&
            el.scrollHeight <= el.clientHeight
        )
    )
    .toBe(true);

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

test("l'écran projeté suit la partie, sans les boutons de l'hôte", async ({
  partie,
}) => {
  const { hote, rejoindre } = partie;
  const ecran = await projeter(hote);

  /** Rien à cliquer hormis le plein écran, et rien qui dépasse. */
  const pretAProjeter = async () => {
    await expect(ecran.getByRole('button')).toHaveText(['Plein écran']);
    await toutTient(ecran);
  };

  // Au salon : de quoi entrer, et qui est là.
  const alice = await rejoindre('Alice');
  const bob = await rejoindre('Bob');
  await expect(ecran.getByText(/^\d{4}\s\d{4}$/)).toBeVisible();
  await expect(ecran.locator('img[src^="data:image/svg"]')).toBeVisible();
  await expect(ecran.getByText('Alice')).toBeVisible();
  await expect(ecran.getByText('2 joueurs connectés')).toBeVisible();
  await pretAProjeter();

  // La question, telle que les joueurs la voient, sans trahir la réponse.
  await bouton(hote, 'Démarrer la partie').click();
  const reponse = (ville: string) =>
    ecran.getByRole('listitem').filter({ hasText: ville });
  const bonne = ecran.getByRole('img', { name: 'Bonne réponse' });
  await expect(reponse('Canberra')).toBeVisible();
  expect(await aspect(reponse('Canberra'))).toEqual(
    await aspect(bouton(alice, 'Canberra'))
  );
  await bouton(alice, 'Canberra').click();
  await expect(ecran.getByText('1/2 ont répondu')).toBeVisible();
  await expect(bonne).toHaveCount(0);
  await pretAProjeter();

  await bouton(bob, 'Sydney').click();
  await expect(
    ecran.getByRole('heading', { name: 'Classement' })
  ).toBeVisible();
  await expect(bonne).toHaveCount(1);
  await expect(reponse('Canberra').locator(bonne)).toBeVisible();
  await expect(reponse('Alice')).toBeVisible();
  await pretAProjeter();

  // Rechargé en pleine partie, il reprend où elle en est.
  await bouton(hote, 'Question suivante').click();
  await bouton(hote, 'Pause').click();
  await ecran.reload();
  await expect(ecran.getByText('Question 2/5')).toBeVisible();
  await expect(ecran.getByText('Pause')).toBeVisible();
  await bouton(hote, 'Clore maintenant').click();
  await bouton(hote, 'Terminer & podium').click();
  await expect(ecran.getByRole('heading', { name: /Podium/ })).toBeVisible();
  await expect(ecran.getByText('Alice')).toBeVisible();
  await pretAProjeter();

  // Ouvert ailleurs que chez l'hôte, il dit quoi faire.
  await bob.goto(`/#/screen/${hote.url().split('/host/')[1]}`);
  await expect(bob.getByText(/depuis l’appareil de l’hôte/)).toBeVisible();

  await bouton(hote, 'Nouvelle partie').click();
  await expect(ecran.getByText(/n’existe plus/)).toBeVisible();
});

test("l'écran projeté montre tout, même les contenus les plus longs", async ({
  partie,
}) => {
  const { hote, rejoindre } = partie;
  const ecran = await projeter(hote);
  await rejoindre('Alice');
  const formats = async () => {
    for (const [width, height] of [
      [1920, 1080],
      [1024, 768],
    ] as const) {
      await ecran.setViewportSize({ width, height });
      await toutTient(ecran);
    }
  };
  const quarante = (i: number) => `Pseudo bien long ${i}`;

  const joueurs = Array.from({ length: 40 }, (_, i) => [
    `j${i}`,
    { pseudo: quarante(i), joinedAt: i + 1, avatar: '🐼' },
  ]);
  await ecrireServeur(hote, 'players', Object.fromEntries(joueurs));
  await expect(ecran.getByText('41 joueurs connectés')).toBeVisible();
  // La dernière arrivée se voit, quel que soit le monde.
  await expect(ecran.getByText('Alice')).toBeInViewport();
  await formats();

  await bouton(hote, 'Démarrer la partie').click();
  await expect(ecran.getByText('Canberra')).toBeVisible();
  const phrase = 'Une phrase assez longue pour remplir plusieurs lignes ';
  await ecrireServeur(hote, 'current', {
    prompt: `${phrase.repeat(5)}FIN`,
    mediaUrl: `data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="teal"/></svg>'
    )}`,
    options: ['a', 'b', 'c', 'd'].map(id => ({
      id,
      label: `${phrase.repeat(2)}${id}`,
    })),
  });
  await expect(ecran.getByRole('heading', { name: /FIN$/ })).toBeVisible();
  await formats();

  await bouton(hote, 'Clore maintenant').click();
  await expect(
    ecran.getByRole('heading', { name: 'Classement' })
  ).toBeVisible();
  await ecrireServeur(hote, 'leaderboard', {
    top: Array.from({ length: 10 }, (_, i) => ({
      uid: `j${i}`,
      pseudo: quarante(i),
      avatar: '🐼',
      total: 9000 - i * 321,
    })),
  });
  await expect(ecran.getByText(quarante(5))).toBeVisible();
  await formats();
});

test.describe('en équipes', () => {
  test.use({ modes: ['Mode équipe'] });

  test('les points des joueurs font ceux de leur équipe', async ({
    partie,
  }) => {
    const { hote, rejoindre } = partie;
    const ecran = await projeter(hote);
    const alice = await rejoindre('Alice', 'Rouge');
    const bob = await rejoindre('Bob', 'Rouge');
    const chloe = await rejoindre('Chloé', 'Bleu');
    const equipes = (page: Page) =>
      page.getByRole('listitem').filter({ hasText: /Rouge|Bleu/ });
    const points = async (nom: string) =>
      Number(
        /\d+$/.exec(
          await hote.getByRole('listitem').filter({ hasText: nom }).innerText()
        )?.[0]
      );

    await bouton(hote, 'Démarrer la partie').click();
    await bouton(alice, 'Canberra').click();
    await bouton(bob, 'Canberra').click();
    await bouton(chloe, 'Sydney').click();
    // Le même classement chez l'hôte, les joueurs et à l'écran projeté.
    for (const page of [hote, alice, chloe, ecran])
      await expect(equipes(page)).toHaveText([/^1Rouge\d{4}$/, /^2Bleu0$/]);
    expect(await points('Rouge')).toBe(
      (await points('Alice')) + (await points('Bob'))
    );
    await toutTient(ecran);

    await bouton(hote, 'Terminer & podium').click();
    await expect(chloe.getByText(/^Tu finis 3e/)).toBeVisible();
    for (const page of [hote, chloe, ecran])
      await expect(equipes(page)).toHaveText([/^1Rouge/, /^2Bleu/]);
    await toutTient(ecran);

    // À la revanche, chacun garde son équipe et repart de zéro.
    await bouton(hote, 'Rejouer avec les mêmes').click();
    await bouton(hote, 'Démarrer la partie').click();
    await bouton(chloe, 'Canberra').click();
    await bouton(alice, 'Sydney').click();
    await bouton(bob, 'Sydney').click();
    await expect(equipes(hote)).toHaveText([/^1Bleu[1-9]\d*$/, /^2Rouge0$/]);
  });
});

test.describe('en élimination', () => {
  test.use({ modes: ['Mode élimination'] });

  test('une erreur sort de la course, jusqu’au dernier en lice', async ({
    partie,
  }) => {
    const { hote, rejoindre } = partie;
    const ecran = await projeter(hote);
    const alice = await rejoindre('Alice');
    const bob = await rejoindre('Bob');
    const chloe = await rejoindre('Chloé');
    const elimine = (page: Page) => page.getByText('💀 Éliminé');
    const classement = hote.getByRole('heading', { name: 'Classement' });

    await bouton(hote, 'Démarrer la partie').click();
    await bouton(alice, 'Canberra').click();
    await bouton(chloe, 'Canberra').click();
    await bouton(bob, 'Sydney').click();
    await expect(classement).toBeVisible();
    await expect(hote.getByText(/2 joueurs encore en lice/)).toBeVisible();
    // Il l'apprend tout de suite, pas à la question suivante.
    await expect(bob.getByText('Raté !')).toBeVisible();
    await expect(elimine(bob)).toBeVisible();
    await expect(elimine(alice)).toBeHidden();

    // Chloé mène largement aux points, puis se trompe.
    const { uid } = (await ficheServeur(hote, 'Chloé'))!;
    await ecrireServeur(hote, `scores/${uid}`, { total: 9000 });

    // Spectateur : il ne peut plus répondre, et on ne l'attend plus.
    await bouton(hote, 'Question suivante').click();
    await expect(bob.getByText('Question 2/5')).toBeVisible();
    await expect(elimine(bob)).toBeVisible();
    await expect(bouton(bob, 'Vrai')).toBeDisabled();
    await bouton(alice, 'Vrai').click();
    await bouton(chloe, 'Faux').click();
    await expect(classement).toBeVisible({ timeout: 5_000 });
    await expect(bob.getByText('Question 2/5')).toBeHidden();
    await expect(elimine(bob)).toBeVisible();
    await expect(bob.getByText('Pas de réponse')).toBeHidden();
    await expect(elimine(chloe)).toBeVisible();

    // Survivre passe avant les points ; le crâne explique l'ordre affiché.
    for (const page of [hote, bob, ecran])
      await expect(
        page.getByRole('listitem').filter({ hasText: /Alice|Bob|Chloé/ })
      ).toHaveText([
        /^1.*Alice\d+$/,
        /^2.*Chloé.*💀.*9000$/,
        /^3.*Bob.*💀.*0$/,
      ]);

    // Plus qu'une en lice : la partie s'arrête là.
    await expect(bouton(hote, 'Question suivante')).toBeHidden();
    await bouton(hote, 'Terminer & podium').click();
    await expect(alice.getByText('Tu finis 1er ! 🎉')).toBeVisible();
    await expect(chloe.getByText(/^Tu finis 2e/)).toBeVisible();

    // La revanche remet tout le monde en course.
    await bouton(hote, 'Rejouer avec les mêmes').click();
    await bouton(hote, 'Démarrer la partie').click();
    await expect(bouton(bob, 'Canberra')).toBeEnabled();
    await expect(elimine(bob)).toBeHidden();
  });
});

test.describe('en élimination par équipes', () => {
  test.use({ modes: ['Mode équipe', 'Mode élimination'] });

  test('l’équipe qui survit passe devant celle qui a plus de points', async ({
    partie,
  }) => {
    const { hote, rejoindre } = partie;
    const ecran = await projeter(hote);
    const alice = await rejoindre('Alice', 'Rouge');
    const bob = await rejoindre('Bob', 'Rouge');
    const chloe = await rejoindre('Chloé', 'Bleu');
    const equipes = (page: Page) =>
      page.getByRole('listitem').filter({ hasText: /Rouge|Bleu/ });

    // Bob tombe, mais Alice tient encore pour les Rouges.
    await bouton(hote, 'Démarrer la partie').click();
    await bouton(alice, 'Canberra').click();
    await bouton(chloe, 'Canberra').click();
    await bouton(bob, 'Sydney').click();
    await expect(equipes(hote)).toHaveCount(2);
    await expect(equipes(hote).filter({ hasText: '💀' })).toHaveCount(0);

    // Les Rouges mènent largement, puis perdent leur dernière joueuse.
    const { uid } = (await ficheServeur(hote, 'Alice'))!;
    await ecrireServeur(hote, `scores/${uid}`, { total: 9000 });
    await bouton(hote, 'Question suivante').click();
    await bouton(chloe, 'Vrai').click();
    await bouton(alice, 'Faux').click();
    for (const page of [hote, bob, ecran])
      await expect(equipes(page)).toHaveText([
        /^1Bleu\d{4}$/,
        /^2Rouge💀9000$/,
      ]);

    await bouton(hote, 'Terminer & podium').click();
    await expect(chloe.getByText('Tu finis 1er ! 🎉')).toBeVisible();
    for (const page of [hote, bob, ecran])
      await expect(equipes(page)).toHaveText([
        /^1Bleu\d{4}$/,
        /^2Rouge💀9000$/,
      ]);
    await toutTient(ecran);
  });
});

test('un joueur exclu ne revient pas, et on joue sans lui', async ({
  partie,
}) => {
  const { hote, pin, rejoindre } = partie;
  const alice = await rejoindre('Alice');
  const bob = await rejoindre('Bob');

  await bouton(hote, 'Exclure Bob').click();
  const retire = bob.getByText('Tu as été retiré', { exact: true });
  await expect(retire).toBeVisible();
  await expect(hote.getByText('1 joueur connecté')).toBeVisible();

  // Ni en rechargeant, ni en ressaisissant le code.
  await bob.reload();
  await expect(retire).toBeVisible();
  await bouton(bob, 'Retour à l’accueil').click();
  await bob.goto(`/#/join?pin=${pin}`);
  await bouton(bob, 'Entrer dans la partie').click();
  await expect(
    bob.getByText('Tu as été retiré de cette partie.')
  ).toBeVisible();
  expect(await ficheServeur(hote, 'Bob')).toBeUndefined();

  await bouton(hote, 'Démarrer la partie').click();
  await bouton(alice, 'Canberra').click();
  await expect(hote.getByRole('heading', { name: 'Classement' })).toBeVisible({
    timeout: 5_000,
  });
  await expect(hote.getByRole('listitem').getByText('Bob')).toBeHidden();
});

test.describe('réponses libres et sondage', () => {
  test.use({
    quiz: {
      id: 'libre',
      title: 'Libre et sondage',
      questions: [
        {
          id: 'pays',
          type: 'free_text',
          prompt: 'De quel pays Amsterdam est-elle la capitale ?',
          timeLimitMs: 60_000,
          basePoints: 1000,
          acceptedAnswers: ['Pays-Bas'],
          caseSensitive: false,
        },
        {
          id: 'gout',
          type: 'poll',
          prompt: 'Plutôt mer ou montagne ?',
          timeLimitMs: 60_000,
          options: [
            { id: 'mer', label: 'Mer' },
            { id: 'montagne', label: 'Montagne' },
          ],
        },
      ],
    },
  });

  test('une faute passe, l’hôte accepte un synonyme, un vote ne vaut rien', async ({
    partie,
  }) => {
    const { hote, rejoindre } = partie;
    const joueurs = {
      Alice: await rejoindre('Alice'),
      Bob: await rejoindre('Bob'),
      Chloé: await rejoindre('Chloé'),
    };
    const repondre = async (page: Page, texte: string) => {
      await page.getByPlaceholder('Ta réponse…').fill(texte);
      await bouton(page, 'Envoyer').click();
    };
    await bouton(hote, 'Démarrer la partie').click();
    await repondre(joueurs.Alice, 'pays bsa');
    await repondre(joueurs.Bob, 'Hollande');
    await repondre(joueurs.Chloé, 'Suède');

    await expect(joueurs.Alice.getByText('Bonne réponse !')).toBeVisible();
    await expect(joueurs.Bob.getByText('Raté !')).toBeVisible();
    // À égalité avec Chloé : l'un ou l'autre peut être 2e.
    await expect(
      joueurs.Bob.getByText(/^Tu es (2e|3e) · 0 pts$/)
    ).toBeVisible();
    await expect(
      hote.getByText('Réponse attendue : « Pays-Bas »')
    ).toBeVisible();

    // L'hôte juge : le synonyme compte, avec les points du moment.
    await bouton(hote, 'Accepter « Hollande »').click();
    await expect(joueurs.Bob.getByText('Bonne réponse !')).toBeVisible();
    await expect(
      joueurs.Bob.getByText(/^Tu es (1er|2e) · [1-9]\d* pts$/)
    ).toBeVisible();
    await expect(joueurs.Chloé.getByText('Raté !')).toBeVisible();
    await expect(bouton(hote, 'Accepter « Hollande »')).toBeHidden();
    await expect(bouton(hote, 'Accepter « Suède »')).toBeVisible();

    const total = async (nom: string) =>
      hote.getByRole('listitem').filter({ hasText: nom }).innerText();
    const avant = await total('Alice');
    await bouton(hote, 'Question suivante').click();
    for (const page of Object.values(joueurs))
      await bouton(page, 'Mer').click();
    await expect(joueurs.Alice.getByText(/Merci pour ton vote/)).toBeVisible();
    await expect(hote.getByRole('img', { name: 'Bonne réponse' })).toHaveCount(
      0
    );
    expect(await total('Alice')).toBe(avant);
  });

  test('sauvegardés en ligne, les quiz reviennent sur un autre appareil', async ({
    partie,
  }) => {
    const { hote, ouvrir } = partie;
    await hote.goto('/#/create');
    await hote.getByText('Sauvegarder mes quiz en ligne').click();
    await bouton(hote, 'Sauvegarder en ligne').click();
    const code = await hote.locator('code').innerText();
    expect(code).toMatch(/^[\w-]{22}$/);

    // La collection se lit sans compte : rien du quiz ne doit y paraître.
    const publique = await fetch(
      'http://127.0.0.1:8080/v1/projects/demo-mister-qowa/databases/(default)/documents/quizzes'
    );
    const contenu = await publique.text();
    expect(contenu).toContain('sealed');
    for (const secret of [code, 'Pays-Bas', 'Amsterdam'])
      expect(contenu).not.toContain(secret);

    // La copie suit les changements, sans rien redemander.
    await hote.getByRole('button', { name: 'Dupliquer' }).first().click();
    const ailleurs = await ouvrir();
    await ailleurs.goto('/#/create');
    await ailleurs.getByText('Sauvegarder mes quiz en ligne').click();
    await expect(async () => {
      await ailleurs.getByLabel('Code de récupération').fill(code);
      await bouton(ailleurs, 'Récupérer des quiz').click();
      await expect(ailleurs.getByText('Libre et sondage (copie)')).toBeVisible({
        timeout: 3_000,
      });
    }).toPass();
    await expect(
      ailleurs.getByText('Libre et sondage', { exact: true })
    ).toHaveCount(1);
  });
});

test('un retardataire joue la question en cours, sous un pseudo libre', async ({
  partie,
}) => {
  const { hote, pin, ouvrir, rejoindre } = partie;
  const alice = await rejoindre('Alice');
  await rejoindre('Bob');

  // « 3, 2, 1 » d'abord : la question n'est ni affichée ni publiée.
  await bouton(hote, 'Démarrer la partie').click();
  await expect(alice.getByText('Prêts ?')).toBeVisible();
  await expect(bouton(alice, 'Canberra')).toBeHidden();
  await expect(bouton(alice, 'Canberra')).toBeVisible();

  const chloe = await ouvrir();
  await chloe.goto(`/#/join?pin=${pin}`);
  await chloe.getByLabel('Ton pseudo').fill('alice');
  await bouton(chloe, 'Entrer dans la partie').click();
  await expect(chloe.getByText(/Ce pseudo est déjà pris/)).toBeVisible();
  await chloe.getByLabel('Ton pseudo').fill('Chloé');
  await bouton(chloe, 'Entrer dans la partie').click();
  await bouton(chloe, 'Canberra').click();
  await expect(hote.getByText('1/3 ont répondu')).toBeVisible();

  // Exclue en pleine question, sa réponse ne compte plus.
  await hote.getByText('Joueurs (3) et code d’entrée').click();
  await bouton(hote, 'Exclure Chloé').click();
  await bouton(hote, 'Exclure').click();
  await expect(
    chloe.getByText('Tu as été retiré', { exact: true })
  ).toBeVisible();
  await expect(hote.getByText('0/2 ont répondu')).toBeVisible();
  await bouton(alice, 'Canberra').click();
  await bouton(hote, 'Clore maintenant').click();
  await expect(alice.getByText(/^Tu es 1er · /)).toBeVisible();
  await expect(
    hote.getByRole('listitem').filter({ hasText: 'Chloé' })
  ).toHaveCount(0);
});

test('les joueurs savent quand l’hôte s’absente, puis ferme la salle', async ({
  partie,
}) => {
  const { hote, rejoindre } = partie;
  const alice = await rejoindre('Alice');
  await rejoindre('Bob');
  const absent = alice.getByText(/L’hôte n’est plus là/);

  // Coupé en plein « 3, 2, 1 » : la question attend son retour, sans se perdre.
  await bouton(hote, 'Démarrer la partie').click();
  await expect(alice.getByText('Prêts ?')).toBeVisible();
  await expect(absent).toBeHidden();
  await hote.context().setOffline(true);
  // Le serveur doit constater la coupure, puis l'écran patiente 3 s.
  await expect(absent).toBeVisible({ timeout: 20_000 });
  await expect(bouton(alice, 'Canberra')).toBeHidden();
  await hote.context().setOffline(false);
  await expect(bouton(alice, 'Canberra')).toBeVisible();
  await expect(absent).toBeHidden();

  // Il passe par l'accueil, et ferme de là.
  await hote.goto('/#/');
  await expect(absent).toBeVisible();
  await bouton(hote, 'Quitter cette partie').click();
  await bouton(hote, 'Fermer la partie').click();
  await expect(alice.getByText('Partie terminée')).toBeVisible();
  await expect(alice.getByText('L’hôte a fermé la salle.')).toBeVisible();
});
