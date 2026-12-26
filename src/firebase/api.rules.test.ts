/**
 * L'API de jeu jouée CONTRE LES VRAIES SECURITY RULES (émulateur RTDB) :
 * rejoindre, perdre le réseau, mettre en pause.
 *
 * Les règles et l'API étaient testées chacune de leur côté, jamais ensemble :
 * le cloisonnement du roster (juin 2026) a interdit à un non-participant de lire
 * `players`, que `joinSession` lisait AVANT d'inscrire le joueur. Plus personne
 * ne pouvait rejoindre une partie, et les deux suites restaient vertes.
 *
 * Lancé par `npm run test:rules`, exclu du run Vitest principal (sans émulateur).
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  get,
  goOffline,
  goOnline,
  ref,
  set,
  type Database,
} from 'firebase/database';
import type { Player, Quiz, Score } from '@shared/contracts';
import { MAX_PLAYERS } from '@shared/gameState';
import rules from '../../database.rules.json?raw';

const HOST = 'host-uid';
const ALICE = 'alice-uid';
const SID = 'sess-join';
const PIN = '87654321';

const session = vi.hoisted(() => ({ db: null as unknown, uid: '' }));
vi.mock('./app', () => ({
  getDb: () => session.db,
  ensureAuth: () => Promise.resolve({ uid: session.uid }),
}));

import {
  closeQuestion,
  closeSession,
  joinSession,
  keepPlayerPresent,
  kickPlayer,
  lookupSession,
  nextQuestion,
  openQuestion,
  acceptAnswer,
  keepHostPresent,
  leaveSession,
  pauseQuestion,
  restartSession,
  submitAnswer,
} from './api';

let env: RulesTestEnvironment;

const asAdmin = (fn: (db: Database) => Promise<unknown>) =>
  env.withSecurityRulesDisabled(async ctx => {
    await fn(ctx.database() as unknown as Database);
  });

/** Lecture HORS règles, par une connexion neuve : ce que le serveur a vraiment. */
async function readNode<T>(path: string): Promise<T | null> {
  let value: T | null = null;
  await asAdmin(async db => {
    value = (await get(ref(db, `sessions/${SID}/${path}`))).val() as T | null;
  });
  return value;
}

const readPlayers = async () =>
  (await readNode<Record<string, Player>>('players')) ?? {};

const seedPlayers = (n: number) =>
  asAdmin(db =>
    set(
      ref(db, `sessions/${SID}/players`),
      Object.fromEntries(
        Array.from({ length: n }, (_, i) => [
          `p${i}`,
          { pseudo: `P${i}`, joinedAt: 1 },
        ])
      )
    )
  );

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-mister-qowa',
    database: { host: '127.0.0.1', port: 9000, rules },
  });
});

beforeEach(async () => {
  await env.clearDatabase();
  await asAdmin(async db => {
    await set(ref(db, `sessions/${SID}`), {
      meta: { hostUid: HOST, quizId: 'q', pin: PIN, createdAt: 1 },
      state: 'LOBBY',
    });
    await set(ref(db, `pins/${PIN}`), SID);
  });
  session.uid = ALICE;
  session.db = env.authenticatedContext(ALICE).database();
});

afterAll(async () => {
  await env?.cleanup();
});

describe('joinSession sous les Security Rules', () => {
  it('un nouveau joueur rejoint la partie', async () => {
    await expect(lookupSession(PIN)).resolves.toMatchObject({ sessionId: SID });
    await expect(joinSession(PIN, 'Alice')).resolves.toMatchObject({
      sessionId: SID,
    });
    expect((await readPlayers())[ALICE]?.pseudo).toBe('Alice');
  });

  it('la dernière place est attribuée', async () => {
    await seedPlayers(MAX_PLAYERS - 1);
    await expect(joinSession(PIN, 'Alice')).resolves.toMatchObject({
      sessionId: SID,
    });
  });

  it('une partie pleine est refusée, sans laisser le joueur inscrit', async () => {
    await seedPlayers(MAX_PLAYERS);
    await expect(joinSession(PIN, 'Alice')).rejects.toMatchObject({
      key: 'err.gameFull',
    });
    const players = await readPlayers();
    expect(players[ALICE]).toBeUndefined();
    expect(Object.keys(players)).toHaveLength(MAX_PLAYERS);
  });

  it('un pseudo déjà pris est refusé, sans laisser le joueur inscrit', async () => {
    await seedPlayers(1);
    await expect(joinSession(PIN, ' p0 ')).rejects.toMatchObject({
      key: 'err.pseudoTaken',
    });
    expect(Object.keys(await readPlayers())).toEqual(['p0']);
    // Revenir sous son propre nom, si.
    await joinSession(PIN, 'Alice');
    await expect(joinSession(PIN, 'Alice')).resolves.toBeDefined();
  });

  it('un retardataire entre en cours de partie, pas en élimination', async () => {
    await asAdmin(db =>
      set(ref(db, `sessions/${SID}/state`), 'QUESTION_ACTIVE')
    );
    await expect(lookupSession(PIN)).resolves.toMatchObject({ sessionId: SID });
    await expect(joinSession(PIN, 'Alice')).resolves.toBeDefined();
    await asAdmin(db =>
      set(ref(db, `sessions/${SID}/meta/eliminationMode`), true)
    );
    for (const essai of [() => lookupSession(PIN), () => joinSession(PIN, 'A')])
      await expect(essai()).rejects.toMatchObject({ key: 'err.gameStarted' });
  });

  it('un joueur banni est refusé avec le bon motif', async () => {
    await asAdmin(db =>
      set(ref(db, `sessions/${SID}/meta/banned/${ALICE}`), true)
    );
    await expect(joinSession(PIN, 'Alice')).rejects.toMatchObject({
      key: 'err.youAreBanned',
    });
  });
});

const question = (id: string): Quiz['questions'][number] => ({
  id,
  type: 'true_false',
  prompt: '?',
  basePoints: 1000,
  timeLimitMs: 2000,
  correct: true,
});
const QUIZ: Quiz = {
  id: 'q',
  title: 'Quiz',
  questions: [question('q0'), question('q1')],
};

/** Exécute une action au nom d'un utilisateur, sur SA connexion. */
async function as<T>(uid: string, db: Database, fn: () => Promise<T>) {
  session.uid = uid;
  session.db = db;
  return fn();
}

/** Annonce puis pose la question, sans attendre le « 3, 2, 1 ». */
async function ask(...args: Parameters<typeof nextQuestion>) {
  await nextQuestion(...args);
  await openQuestion(...args);
}

const connect = (uid: string) =>
  env.authenticatedContext(uid).database() as unknown as Database;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('un joueur qui perd le réseau', () => {
  let alice: Database;
  let host: Database;
  let leave: () => void = () => undefined;

  const asHost = <T>(fn: () => Promise<T>) => as(HOST, host, fn);

  beforeEach(async () => {
    alice = connect(ALICE);
    host = connect(HOST);
    const { player } = await as(ALICE, alice, () =>
      joinSession(PIN, 'Alice', 't1', '🦊')
    );
    leave = await as(ALICE, alice, () =>
      Promise.resolve(keepPlayerPresent(SID, ALICE, player))
    );
  });

  afterEach(() => leave());

  /** Le départ en jeu n'est protégé qu'une fois confirmé par le serveur. */
  const startGame = async () => {
    await asHost(() => ask(SID, QUIZ, 0));
    await sleep(500);
  };

  it('au salon : il disparaît, puis revient tout seul', async () => {
    await sleep(500);
    goOffline(alice);
    await vi.waitFor(async () => expect(await readPlayers()).toEqual({}), 5000);
    goOnline(alice);
    await vi.waitFor(
      async () =>
        expect((await readPlayers())[ALICE]).toMatchObject({
          pseudo: 'Alice',
          teamId: 't1',
          avatar: '🦊',
        }),
      5000
    );
  });

  it('en jeu : il garde sa place, son nom et son score', async () => {
    await startGame();
    await as(ALICE, alice, () => submitAnswer(SID, 'q0', 'true'));
    goOffline(alice);
    await vi.waitFor(
      async () =>
        expect((await readPlayers())[ALICE]?.lastSeen).toBeTypeOf('number'),
      5000
    );
    await asHost(() => closeQuestion(SID, QUIZ, 0));
    expect(await readNode('leaderboard/top')).toMatchObject([
      { uid: ALICE, pseudo: 'Alice', avatar: '🦊' },
    ]);
    goOnline(alice);
    await vi.waitFor(async () => {
      const back = (await readPlayers())[ALICE];
      expect(back).toMatchObject({ pseudo: 'Alice', teamId: 't1' });
      expect(back?.lastSeen).toBeUndefined();
    }, 5000);
  });

  it('coupé au salon, revenu après le départ : il joue', async () => {
    await sleep(500);
    goOffline(alice);
    await vi.waitFor(async () => expect(await readPlayers()).toEqual({}), 5000);
    await asHost(() => ask(SID, QUIZ, 0));
    goOnline(alice);
    await vi.waitFor(
      async () => expect((await readPlayers())[ALICE]?.pseudo).toBe('Alice'),
      5000
    );
  });

  it('la revanche ne garde pas les joueurs partis', async () => {
    await startGame();
    goOffline(alice);
    await vi.waitFor(
      async () => expect((await readPlayers())[ALICE]?.lastSeen).toBeDefined(),
      5000
    );
    await asHost(() => restartSession(SID, QUIZ));
    expect(await readPlayers()).toEqual({});
  });

  it("exclu ou salle fermée : son retour n'écrit rien", async () => {
    await startGame();
    goOffline(alice);
    await vi.waitFor(
      async () => expect((await readPlayers())[ALICE]?.lastSeen).toBeDefined(),
      5000
    );
    await asHost(() => kickPlayer(SID, ALICE));
    goOnline(alice);
    await sleep(1000);
    expect(await readPlayers()).toEqual({});

    goOffline(alice);
    await sleep(300);
    await asHost(() => closeSession(SID, PIN));
    goOnline(alice);
    await sleep(1000);
    expect(await readNode('')).toBeNull();
  });

  it('salle fermée pendant qu’il est là : sa coupure ne la recrée pas', async () => {
    await startGame();
    await asHost(() => closeSession(SID, PIN));
    goOffline(alice);
    await sleep(1000);
    expect(await readNode('')).toBeNull();
  });
});

describe('la clôture', () => {
  it('jouée deux fois au même instant ne compte les points qu’une fois', async () => {
    const alice = connect(ALICE);
    const host = connect(HOST);
    await as(ALICE, alice, () => joinSession(PIN, 'Alice'));
    await as(HOST, host, () => ask(SID, QUIZ, 0));
    await as(ALICE, alice, () => submitAnswer(SID, 'q0', 'true'));
    // Le bouton de l'hôte et la clôture automatique.
    await as(HOST, host, () =>
      Promise.all([closeQuestion(SID, QUIZ, 0), closeQuestion(SID, QUIZ, 0)])
    );
    expect(await readNode(`scores/${ALICE}`)).toMatchObject({ streak: 1 });
  });
});

describe('la pause', () => {
  let alice: Database;
  let host: Database;
  const asHost = <T>(fn: () => Promise<T>) => as(HOST, host, fn);

  beforeEach(async () => {
    alice = connect(ALICE);
    host = connect(HOST);
    await as(ALICE, alice, () => joinSession(PIN, 'Alice'));
    await asHost(() => ask(SID, QUIZ, 0));
  });

  it('ne coûte pas de points à qui répond après', async () => {
    await asHost(() => pauseQuestion(SID, true));
    await sleep(1200);
    await asHost(() => pauseQuestion(SID, false));
    await as(ALICE, alice, () => submitAnswer(SID, 'q0', 'true'));
    await asHost(() => closeQuestion(SID, QUIZ, 0));
    // 1,2 s de pause sur 2 s : comptée, elle plafonnerait le score à 700.
    const score = await readNode<Score>(`scores/${ALICE}`);
    expect(score?.total).toBeGreaterThan(800);
  });

  it('ne bloque pas la question suivante', async () => {
    await asHost(() => pauseQuestion(SID, true));
    await asHost(() => closeQuestion(SID, QUIZ, 0));
    await asHost(() => ask(SID, QUIZ, 1));
    expect(await readNode('meta/paused')).toBeNull();
    await expect(
      as(ALICE, alice, () => submitAnswer(SID, 'q1', 'true'))
    ).resolves.toBeUndefined();
  });
});

describe('les gestes de l’hôte en cours de partie', () => {
  let alice: Database;
  let host: Database;
  const asAlice = <T>(fn: () => Promise<T>) => as(ALICE, alice, fn);
  const asHost = <T>(fn: () => Promise<T>) => as(HOST, host, fn);

  beforeEach(async () => {
    alice = connect(ALICE);
    host = connect(HOST);
    await asAlice(() => joinSession(PIN, 'Alice', 'red'));
  });

  it('une question annoncée ne montre pas encore son texte', async () => {
    const quiz = {
      ...QUIZ,
      questions: [{ ...question('q0'), prompt: 'Secret' }],
    };
    await asHost(() => nextQuestion(SID, quiz, 0));
    expect(JSON.stringify(await readNode('current'))).not.toContain('Secret');
    await asHost(() => openQuestion(SID, quiz, 0));
    expect(await readNode('current')).toMatchObject({ prompt: 'Secret' });
  });

  it('accepter une réponse libre rend les points, une seule fois', async () => {
    const quiz: Quiz = {
      ...QUIZ,
      questions: [
        {
          id: 'q0',
          type: 'free_text',
          prompt: '?',
          basePoints: 1000,
          timeLimitMs: 5000,
          acceptedAnswers: ['Pays-Bas'],
          caseSensitive: false,
        },
      ],
    };
    await asHost(() => ask(SID, quiz, 0));
    await asAlice(() => submitAnswer(SID, 'q0', 'Hollande'));
    await asHost(() => closeQuestion(SID, quiz, 0));
    expect(await readNode(`scores/${ALICE}`)).toEqual({ total: 0, streak: 0 });

    const fixed = await asHost(() => acceptAnswer(SID, quiz, 0, 'Hollande'));
    await asHost(() => acceptAnswer(SID, fixed, 0, 'Hollande'));
    const score = await readNode<Score>(`scores/${ALICE}`);
    expect(score?.streak).toBe(1);
    expect(score?.total).toBeGreaterThan(500);
    expect(score?.total).toBeLessThanOrEqual(1000);
    expect(await readNode('leaderboard/top/0/total')).toBe(score?.total);
    expect(await readNode(`reveal/q0/${ALICE}/correct`)).toBe(true);
  });

  it('un joueur exclu après avoir répondu disparaît du classement', async () => {
    await asHost(() => ask(SID, QUIZ, 0));
    await asAlice(() => submitAnswer(SID, 'q0', 'true'));
    await asHost(() => kickPlayer(SID, ALICE));
    await asHost(() => closeQuestion(SID, QUIZ, 0));
    expect(await readNode('scores')).toBeNull();
    expect(await readNode('leaderboard')).toBeNull();
  });

  it('exclu devant le classement, il en sort aussitôt', async () => {
    await asHost(() => ask(SID, QUIZ, 0));
    await asAlice(() => submitAnswer(SID, 'q0', 'true'));
    await asHost(() => closeQuestion(SID, QUIZ, 0));
    expect(await readNode('leaderboard/top/0/pseudo')).toBe('Alice');
    await asHost(() => kickPlayer(SID, ALICE));
    expect(await readNode('scores')).toBeNull();
    expect(await readNode('leaderboard')).toBeNull();
  });

  it('son départ est daté par le serveur, son retour l’efface', async () => {
    const stop = await asHost(() => Promise.resolve(keepHostPresent(SID)));
    await sleep(500);
    goOffline(host);
    await vi.waitFor(
      async () => expect(await readNode('meta/hostLeftAt')).not.toBeNull(),
      5000
    );
    goOnline(host);
    await vi.waitFor(
      async () => expect(await readNode('meta/hostLeftAt')).toBeNull(),
      5000
    );
    // Quitter l'écran d'animation compte aussi.
    stop();
    await vi.waitFor(
      async () => expect(await readNode('meta/hostLeftAt')).not.toBeNull(),
      5000
    );
  });

  it('salle fermée : le départ de l’hôte ne la recrée pas', async () => {
    const stop = await asHost(() => Promise.resolve(keepHostPresent(SID)));
    await sleep(500);
    await asHost(() => closeSession(SID, PIN));
    stop();
    await sleep(500);
    expect(await readNode('')).toBeNull();
  });

  it('un joueur qui quitte sort du salon ; en jeu, on ne l’attend plus', async () => {
    await asHost(() => ask(SID, QUIZ, 0));
    await asAlice(() => leaveSession(SID));
    expect((await readPlayers())[ALICE]?.lastSeen).toBeDefined();
    await asHost(() => restartSession(SID, QUIZ));
    await asAlice(() => joinSession(PIN, 'Alice'));
    await asAlice(() => leaveSession(SID));
    expect(await readPlayers()).toEqual({});
  });
});
