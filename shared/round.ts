/**
 * Clôture d'une question — LOGIQUE PURE testable (extraite de l'I/O host).
 * À partir des réponses dédupliquées et des scores précédents, calcule les
 * nouveaux scores, le reveal par joueur et la bonne réponse. Aucune dépendance
 * Firebase : c'est le cœur métier, exercé directement par les tests.
 */
import type { Player, Question, Score, PlayerReveal } from './contracts';
import { isCorrect, correctChoiceOf, basePointsOf } from './game';
import { computeScore } from './scoring';
import { LEADERBOARD_TOP } from './gameState';

export interface RoundAnswer {
  choice: string;
  serverTs?: number;
}

export interface RoundResult {
  /** Scores mis à jour pour les SEULS joueurs ayant répondu. */
  scores: Record<string, Score>;
  /** Reveal par joueur (correct/awarded/temps/total). */
  reveals: Record<string, PlayerReveal>;
  /** Bonne réponse publiable, ou null pour un sondage (pas de scoring). */
  correctChoice: string | null;
}

/** Temps passé en pause entre l'ouverture de la question et `ts`. */
function pausedBefore(pauses: Record<string, number>, ts: number): number {
  return Object.entries(pauses).reduce(
    (sum, [at, ms]) => sum + Math.min(ms, Math.max(0, ts - Number(at))),
    0
  );
}

export function scoreRound(
  q: Question,
  answers: Record<string, RoundAnswer>,
  prevScores: Record<string, Score>,
  activatedAt: number,
  streakBonusPct: number,
  /** Pauses de la question (`current/pauses`) : début -> durée, en ms. */
  pauses: Record<string, number> = {}
): RoundResult {
  const scores: Record<string, Score> = {};
  const reveals: Record<string, PlayerReveal> = {};

  // Sondage : ni score, ni série, ni reveal.
  if (q.type === 'poll') return { scores, reveals, correctChoice: null };

  for (const [pid, ans] of Object.entries(answers)) {
    const correct = isCorrect(q, ans.choice);
    const answeredAt = ans.serverTs ?? activatedAt;
    const responseTimeMs = Math.max(
      0,
      answeredAt - activatedAt - pausedBefore(pauses, answeredAt)
    );
    const prev = prevScores[pid] ?? { total: 0, streak: 0 };
    const awarded = computeScore({
      correct,
      responseTimeMs,
      timeLimitMs: q.timeLimitMs,
      basePoints: basePointsOf(q),
      streakBefore: prev.streak,
      streakBonusPct,
    });
    const newScore: Score = {
      total: prev.total + awarded,
      streak: correct ? prev.streak + 1 : 0,
    };
    scores[pid] = newScore;
    reveals[pid] = { correct, awarded, responseTimeMs, total: newScore.total };
  }

  return { scores, reveals, correctChoice: correctChoiceOf(q) };
}

/**
 * Mode élimination : renvoie les joueurs qui TOMBENT à cette question
 * (mauvaise réponse ou silence), parmi les joueurs encore en course.
 * Les sondages n'éliminent personne.
 */
export function eliminateAfterRound(
  q: Question,
  answers: Record<string, RoundAnswer>,
  playerIds: string[],
  prevScores: Record<string, Score>
): string[] {
  if (q.type === 'poll') return [];
  return playerIds.filter(pid => {
    if (prevScores[pid]?.eliminated) return false; // déjà hors course
    const a = answers[pid];
    return !a || !isCorrect(q, a.choice);
  });
}

/**
 * Plus personne à attendre : tous les joueurs présents et encore en course ont
 * répondu. Un joueur déconnecté (`lastSeen`) ne retient pas les autres.
 */
export function everyoneAnswered(
  players: Record<string, Player>,
  scores: Record<string, Score>,
  answered: string[]
): boolean {
  if (answered.length === 0) return false;
  const done = new Set(answered);
  return Object.entries(players).every(
    ([pid, p]) => done.has(pid) || p.lastSeen || scores[pid]?.eliminated
  );
}

/** Compte réponses & bonnes réponses d'une question (pour les stats post-partie). */
export function tallyAnswers(
  q: Question,
  answers: Record<string, RoundAnswer>
): { answered: number; correct: number } {
  let correct = 0;
  for (const a of Object.values(answers)) {
    if (isCorrect(q, a.choice)) correct += 1;
  }
  return { answered: Object.keys(answers).length, correct };
}

export type PlayerLite = { pseudo: string; teamId?: string; avatar?: string };

/**
 * Classement tronqué (avec avatar quand présent) à partir des scores. En mode
 * élimination, survivre prime : les joueurs encore en lice passent devant les
 * éliminés, quels que soient les points.
 */
export function buildRanking(
  scores: Record<string, Score>,
  players: Record<string, PlayerLite>
) {
  return Object.entries(scores)
    .map(([pid, s]) => {
      const av = players[pid]?.avatar;
      return {
        uid: pid,
        pseudo: players[pid]?.pseudo ?? '?',
        total: s.total,
        ...(av ? { avatar: av } : {}),
        ...(s.eliminated ? { eliminated: true } : {}),
      };
    })
    .sort(
      (a, b) =>
        Number(a.eliminated ?? false) - Number(b.eliminated ?? false) ||
        b.total - a.total
    )
    .slice(0, LEADERBOARD_TOP);
}
