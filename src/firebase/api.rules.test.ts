/**
 * `joinSession` joué CONTRE LES VRAIES SECURITY RULES (émulateur RTDB).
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
import { get, ref, set, type Database } from 'firebase/database';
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

import { joinSession, lookupSession } from './api';

let env: RulesTestEnvironment;

const asAdmin = (fn: (db: Database) => Promise<unknown>) =>
  env.withSecurityRulesDisabled(async ctx => {
    await fn(ctx.database() as unknown as Database);
  });

async function readPlayers(): Promise<Record<string, { pseudo: string }>> {
  let players = {};
  await asAdmin(async db => {
    players = (await get(ref(db, `sessions/${SID}/players`))).val() ?? {};
  });
  return players;
}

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
    await expect(joinSession(PIN, 'Alice')).resolves.toEqual({
      sessionId: SID,
    });
    expect((await readPlayers())[ALICE]?.pseudo).toBe('Alice');
  });

  it('la dernière place est attribuée', async () => {
    await seedPlayers(MAX_PLAYERS - 1);
    await expect(joinSession(PIN, 'Alice')).resolves.toEqual({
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

  it('un joueur banni est refusé avec le bon motif', async () => {
    await asAdmin(db =>
      set(ref(db, `sessions/${SID}/meta/banned/${ALICE}`), true)
    );
    await expect(joinSession(PIN, 'Alice')).rejects.toMatchObject({
      key: 'err.youAreBanned',
    });
  });
});
