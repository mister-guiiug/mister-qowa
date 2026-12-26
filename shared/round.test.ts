import { describe, it, expect } from 'vitest';
import {
  scoreRound,
  eliminateAfterRound,
  everyoneAnswered,
  buildRanking,
  acceptLate,
  groupFreeAnswers,
} from './round';
import { STREAK_BONUS_PCT } from './gameState';
import type { Question, Score } from './contracts';

const mcq: Question = {
  id: 'q1',
  type: 'multiple_choice',
  prompt: 'Capitale de la France ?',
  timeLimitMs: 20000,
  basePoints: 1000,
  options: [
    { id: 'a', label: 'Paris' },
    { id: 'b', label: 'Lyon' },
  ],
  correctOptionId: 'a',
};

describe('scoreRound', () => {
  it('récompense une bonne réponse et incrémente la série', () => {
    const r = scoreRound(
      mcq,
      { u1: { choice: 'a', serverTs: 0 } },
      {},
      0,
      STREAK_BONUS_PCT
    );
    expect(r.correctChoice).toBe('a');
    expect(r.scores.u1!.total).toBeGreaterThan(0);
    expect(r.scores.u1!.streak).toBe(1);
    expect(r.reveals.u1!.correct).toBe(true);
  });

  it('donne 0 et remet la série à zéro sur mauvaise réponse', () => {
    const prev: Record<string, Score> = { u1: { total: 500, streak: 3 } };
    const r = scoreRound(
      mcq,
      { u1: { choice: 'b', serverTs: 100 } },
      prev,
      0,
      STREAK_BONUS_PCT
    );
    expect(r.reveals.u1!.correct).toBe(false);
    expect(r.reveals.u1!.awarded).toBe(0);
    expect(r.scores.u1!.total).toBe(500); // inchangé
    expect(r.scores.u1!.streak).toBe(0);
  });

  it('le temps de pause ne compte pas dans le temps de réponse', () => {
    const at = 1_000_000;
    const r = scoreRound(
      mcq,
      {
        // Pauses : 10 s à t+4 s, puis 5 s à t+16 s.
        avant: { choice: 'a', serverTs: at + 2_000 },
        entre: { choice: 'a', serverTs: at + 15_000 },
        apres: { choice: 'a', serverTs: at + 25_000 },
      },
      {},
      at,
      0,
      { [at + 4_000]: 10_000, [at + 16_000]: 5_000 }
    );
    expect(r.reveals.avant!.responseTimeMs).toBe(2_000);
    expect(r.reveals.entre!.responseTimeMs).toBe(5_000);
    expect(r.reveals.apres!.responseTimeMs).toBe(10_000);
    expect(r.scores.apres!.total).toBe(750);
  });

  it('répondre vite rapporte plus que répondre tard', () => {
    const fast = scoreRound(mcq, { u: { choice: 'a', serverTs: 0 } }, {}, 0, 0);
    const slow = scoreRound(
      mcq,
      { u: { choice: 'a', serverTs: 20000 } },
      {},
      0,
      0
    );
    expect(fast.scores.u!.total).toBeGreaterThan(slow.scores.u!.total);
  });

  it('ne score pas un sondage (correctChoice null, scores vides)', () => {
    const poll: Question = {
      id: 'p',
      type: 'poll',
      prompt: 'Ton avis ?',
      timeLimitMs: 15000,
      options: [
        { id: 'x', label: 'X' },
        { id: 'y', label: 'Y' },
      ],
    };
    const r = scoreRound(poll, { u: { choice: 'x' } }, {}, 0, STREAK_BONUS_PCT);
    expect(r.correctChoice).toBeNull();
    expect(Object.keys(r.scores)).toHaveLength(0);
    expect(Object.keys(r.reveals)).toHaveLength(0);
  });

  it('ne touche pas les joueurs sans réponse', () => {
    const r = scoreRound(
      mcq,
      { u1: { choice: 'a', serverTs: 0 } },
      { u2: { total: 800, streak: 2 } },
      0,
      STREAK_BONUS_PCT
    );
    expect(r.scores.u2).toBeUndefined();
  });
});

describe('eliminateAfterRound', () => {
  const players = ['u1', 'u2', 'u3', 'u4'];

  it('élimine les mauvaises réponses ET les silencieux, garde les bons', () => {
    const fallen = eliminateAfterRound(
      mcq,
      { u1: { choice: 'a' }, u2: { choice: 'b' } }, // u3/u4 silencieux
      players,
      {}
    );
    expect(fallen.sort()).toEqual(['u2', 'u3', 'u4']);
  });

  it('ne ré-élimine pas un joueur déjà hors course', () => {
    const fallen = eliminateAfterRound(mcq, {}, players, {
      u1: { total: 100, streak: 0, eliminated: true },
    });
    expect(fallen).not.toContain('u1');
    expect(fallen.sort()).toEqual(['u2', 'u3', 'u4']);
  });

  it("un sondage n'élimine personne", () => {
    const poll: Question = {
      id: 'p',
      type: 'poll',
      prompt: '?',
      timeLimitMs: 10000,
      options: [
        { id: 'x', label: 'X' },
        { id: 'y', label: 'Y' },
      ],
    };
    expect(eliminateAfterRound(poll, {}, players, {})).toEqual([]);
  });
});

describe('everyoneAnswered', () => {
  const p = (lastSeen?: number) => ({
    pseudo: 'x',
    joinedAt: 1,
    ...(lastSeen ? { lastSeen } : {}),
  });

  it('attend tous les joueurs présents', () => {
    const players = { a: p(), b: p() };
    expect(everyoneAnswered(players, {}, ['a'])).toBe(false);
    expect(everyoneAnswered(players, {}, ['a', 'b'])).toBe(true);
  });

  it("n'attend ni les absents ni les éliminés", () => {
    const players = { a: p(), parti: p(99), sorti: p() };
    const scores = { sorti: { total: 0, streak: 0, eliminated: true } };
    expect(everyoneAnswered(players, scores, ['a'])).toBe(true);
  });

  it('ne clôt pas une question sans aucune réponse', () => {
    expect(everyoneAnswered({}, {}, [])).toBe(false);
    expect(everyoneAnswered({ parti: p(99) }, {}, [])).toBe(false);
  });
});

describe('buildRanking', () => {
  const noms = (scores: Record<string, Score>) =>
    buildRanking(
      scores,
      Object.fromEntries(Object.keys(scores).map(id => [id, { pseudo: id }]))
    ).map(e => e.pseudo);
  const hors = (total: number): Score => ({
    total,
    streak: 0,
    eliminated: true,
  });
  const enLice = (total: number): Score => ({ total, streak: 1 });

  it('classe aux points', () => {
    expect(noms({ a: enLice(10), b: enLice(30), c: enLice(20) })).toEqual([
      'b',
      'c',
      'a',
    ]);
  });

  it('place un survivant devant un éliminé qui a plus de points', () => {
    expect(noms({ rapide: hors(4370), survivant: enLice(4200) })).toEqual([
      'survivant',
      'rapide',
    ]);
  });

  it('départage aux points les survivants, puis les éliminés', () => {
    expect(
      noms({ e1: hors(500), s1: enLice(10), e2: hors(900), s2: enLice(20) })
    ).toEqual(['s2', 's1', 'e2', 'e1']);
  });

  it('signale les éliminés, et eux seuls', () => {
    const [premier, second] = buildRanking(
      { a: enLice(1), b: hors(2) },
      { a: { pseudo: 'A' }, b: { pseudo: 'B' } }
    );
    expect(premier).not.toHaveProperty('eliminated');
    expect(second).toMatchObject({ pseudo: 'B', eliminated: true });
  });
});

describe('réponse libre acceptée après coup', () => {
  const libre: Question = {
    id: 'l',
    type: 'free_text',
    prompt: '?',
    timeLimitMs: 10_000,
    basePoints: 1000,
    acceptedAnswers: ['Pays-Bas'],
    caseSensitive: false,
  };
  const avant = { u1: { total: 500, streak: 2 } };

  it('rend exactement les points d’une bonne réponse', () => {
    const answers = { u1: { choice: 'Hollande', serverTs: 5_000 } };
    const refusee = scoreRound(libre, answers, avant, 1_000, 10);
    expect(refusee.scores.u1).toEqual({ total: 500, streak: 0 });

    const elargie: Question = {
      ...libre,
      acceptedAnswers: ['Pays-Bas', 'Hollande'],
    };
    const juste = scoreRound(elargie, answers, avant, 1_000, 10);
    expect(
      acceptLate(elargie, refusee.reveals.u1!, refusee.scores.u1!, 10)
    ).toEqual({ score: juste.scores.u1, reveal: juste.reveals.u1 });
  });

  it('remet en course un joueur éliminé à cette question', () => {
    const { reveals } = scoreRound(
      libre,
      { u1: { choice: 'Hollande', serverTs: 5_000 } },
      avant,
      1_000,
      10
    );
    const { score } = acceptLate(
      libre,
      reveals.u1!,
      { total: 500, streak: 0, eliminated: true },
      10
    );
    expect(score).not.toHaveProperty('eliminated');
  });

  it('regroupe les réponses identiques, les plus fréquentes d’abord', () => {
    expect(
      groupFreeAnswers(libre, ['Hollande', 'pays-bas', ' hollande ', 'Suède'])
    ).toEqual([
      { text: 'Hollande', count: 2, correct: false },
      { text: 'pays-bas', count: 1, correct: true },
      { text: 'Suède', count: 1, correct: false },
    ]);
  });
});
