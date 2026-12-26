/**
 * Accès backend — mode SPARK (sans Cloud Functions). L'autorité est côté HOST :
 * le host détient le quiz localement (réponses jamais publiées aux joueurs),
 * écrit l'état/scores, et les Security Rules garantissent que seul le host écrit
 * ces nœuds et qu'un joueur n'écrit que SA réponse {choice, serverTs}.
 */
import {
  ref,
  set,
  get,
  update,
  push,
  runTransaction,
  serverTimestamp,
  onDisconnect,
  onValue,
} from 'firebase/database';
import { getDb, ensureAuth } from './app';
import {
  pinIndexPath,
  sessionPath,
  metaPath,
  hostLeftAtPath,
  statePath,
  currentPath,
  playerPath,
  playerLastSeenPath,
  playersPath,
  scorePath,
  scoresPath,
  leaderboardPath,
  answersQuestionPath,
  answerPath,
  revealPath,
  playerRevealPath,
  reactionsPath,
  teamLeaderboardPath,
} from '@shared/paths';
import { teamStandings, type Team } from '@shared/teams';
import {
  PIN_LENGTH,
  MAX_PLAYERS,
  STREAK_BONUS_PCT,
  joinRefusal,
} from '@shared/gameState';
import { normalizeFreeText } from '@shared/normalize';
import {
  scoreRound,
  tallyAnswers,
  eliminateAfterRound,
  type RoundAnswer,
  buildRanking,
  acceptLate,
  type PlayerLite,
} from '@shared/round';
import { isCorrect, publicQuestionFields } from '@shared/game';
import type { Player, PlayerReveal, Quiz, Score } from '@shared/contracts';
import { generateCode } from '@mister-guiiug/dev-pwa-config/pairing';
import { AppError } from '../lib/appError';
import { reportError } from '../lib/report';
import { addBreadcrumb } from '../lib/breadcrumbs';
import { createLogger } from '@mister-guiiug/dev-pwa-config/logger';

const log = createLogger('firebase');

type AnswerNode = { choice: string; serverTs: number };

const sleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Écriture host CRITIQUE (transition d'état, scoring) : une re-tentative après
 * un court délai si le 1er essai échoue (coupure réseau passagère), puis on
 * trace et on remonte l'erreur au lieu de la perdre silencieusement.
 */
async function hostWrite<T>(label: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch {
    await sleep(600); // re-tentative après une coupure réseau passagère
    try {
      return await fn();
    } catch (second) {
      reportError(second, { host: label, retried: true });
      throw second instanceof Error ? second : new Error(String(second));
    }
  }
}

/** Les classements à publier, joueurs et équipes, d'après les scores. */
function standings(
  sessionId: string,
  scores: Record<string, Score>,
  players: Record<string, PlayerLite>,
  teams: Team[] | null | undefined
): Record<string, unknown> {
  return {
    [leaderboardPath(sessionId)]: buildRanking(scores, players),
    ...(teams?.length
      ? {
          [teamLeaderboardPath(sessionId)]: teamStandings(
            teams,
            scores,
            players
          ),
        }
      : {}),
  };
}

/* ---------- host ---------- */

export async function createSession(
  quiz: Quiz,
  teams?: Team[],
  opts?: { elimination?: boolean }
): Promise<{ sessionId: string; pin: string }> {
  const user = await ensureAuth();
  const db = getDb();
  const sessionId = push(ref(db, 'sessions')).key as string;

  // meta EN PREMIER, SANS pin : la Rule d'allocation d'un PIN vérifie désormais
  // que l'alias pointe vers une session dont meta/hostUid est bien l'auteur
  // (empêche de réserver un alias pour une session étrangère).
  await set(ref(db, metaPath(sessionId)), {
    hostUid: user.uid,
    quizId: quiz.id,
    createdAt: Date.now(),
    totalQuestions: quiz.questions.length,
    ...(teams && teams.length ? { teams } : {}),
    ...(opts?.elimination ? { eliminationMode: true } : {}),
  });

  let pin = '';
  for (let i = 0; i < 12; i += 1) {
    // PIN numérique via le socle : aléa crypto, équiprobable (sans biais `%`).
    const cand = generateCode(PIN_LENGTH, { alphabet: 'numeric' });
    const res = await runTransaction(ref(db, pinIndexPath(cand)), cur =>
      cur === null ? sessionId : undefined
    );
    if (res.committed) {
      pin = cand;
      break;
    }
  }
  if (!pin) {
    // Aucun PIN libre en 12 essais : on retire la meta orpheline avant d'échouer.
    await set(ref(db, sessionPath(sessionId)), null).catch(() => undefined);
    throw new AppError('err.pinAllocFailed');
  }

  await update(ref(db, metaPath(sessionId)), { pin });
  await set(ref(db, statePath(sessionId)), 'LOBBY');
  return { sessionId, pin };
}

/**
 * Annonce une question : « 3, 2, 1 », le temps que chacun lève les yeux. Son
 * texte n'est PAS encore publié : `current` est lisible par tous, et un joueur
 * curieux prendrait de l'avance. `openQuestion` la pose ensuite.
 */
export async function nextQuestion(
  sessionId: string,
  quiz: Quiz,
  index: number
): Promise<void> {
  if (index >= quiz.questions.length) throw new AppError('err.noMoreQuestions');
  addBreadcrumb('host', `nextQuestion#${index}`);
  const db = getDb();
  const q = quiz.questions[index];
  if (!q) throw new AppError('err.noMoreQuestions');
  await hostWrite('nextQuestion', () =>
    update(ref(db), {
      // Question close ou sautée EN PAUSE : la suivante démarrerait bloquée.
      [`${metaPath(sessionId)}/paused`]: null,
      [`${metaPath(sessionId)}/pausedAt`]: null,
      [currentPath(sessionId)]: {
        questionId: q.id,
        index,
        total: quiz.questions.length,
        type: q.type,
        prompt: '',
        timeLimitMs: q.timeLimitMs,
        scored: q.type !== 'poll',
        activatedAt: serverTimestamp(),
      },
      [statePath(sessionId)]: 'QUESTION_COUNTDOWN',
    })
  );
}

/** Pose la question annoncée par `nextQuestion` ; sans effet si elle l'est déjà. */
export async function openQuestion(
  sessionId: string,
  quiz: Quiz,
  index: number
): Promise<void> {
  const db = getDb();
  const q = quiz.questions[index];
  if (!q) return;
  const state = (await get(ref(db, statePath(sessionId)))).val();
  if (state !== 'QUESTION_COUNTDOWN') return;
  await hostWrite('openQuestion', () =>
    update(ref(db), {
      [currentPath(sessionId)]: {
        ...publicQuestionFields(q, index, quiz.questions.length),
        activatedAt: serverTimestamp(),
      },
      [statePath(sessionId)]: 'QUESTION_ACTIVE',
    })
  );
}

export async function closeQuestion(
  sessionId: string,
  quiz: Quiz,
  index: number
): Promise<void> {
  const db = getDb();
  const q = quiz.questions[index];
  if (!q) return;
  const [stateSnap, curSnap, ansSnap, scoresSnap, playersSnap, metaSnap] =
    await Promise.all([
      get(ref(db, statePath(sessionId))),
      get(ref(db, currentPath(sessionId))),
      get(ref(db, answersQuestionPath(sessionId, q.id))),
      get(ref(db, scoresPath(sessionId))),
      get(ref(db, playersPath(sessionId))),
      get(ref(db, metaPath(sessionId))),
    ]);
  // Idempotence : on ne score qu'une fois (clôture manuelle + auto-clôture).
  // L'état se lit EN MÊME TEMPS que les scores : lu avant, une autre clôture
  // passée entre-temps verrait ses points comptés deux fois.
  if (stateSnap.val() !== 'QUESTION_ACTIVE') return;
  addBreadcrumb('host', `closeQuestion#${index}`);
  const cur = curSnap.val() as {
    activatedAt?: number;
    pauses?: Record<string, number>;
  } | null;
  const activatedAt = cur?.activatedAt ?? Date.now();
  const shards = (ansSnap.val() ?? {}) as Record<
    string,
    Record<string, AnswerNode>
  >;
  const scores = (scoresSnap.val() ?? {}) as Record<string, Score>;
  const players = (playersSnap.val() ?? {}) as Record<string, PlayerLite>;

  // Dédup par joueur (1re réponse retenue) — écriture multi-shard forgée neutralisée.
  const flat = new Map<string, AnswerNode>();
  for (const shard of Object.values(shards)) {
    for (const [pid, ans] of Object.entries(shard)) {
      if (!flat.has(pid)) flat.set(pid, ans);
    }
  }
  const meta = metaSnap.val() as {
    teams?: Team[];
    eliminationMode?: boolean;
    banned?: Record<string, boolean>;
  } | null;
  const elimination = meta?.eliminationMode === true;
  // Ne marquent pas de points : les joueurs hors course (mode élimination), et
  // un joueur exclu après avoir répondu, qui reviendrait au classement.
  const answers = Object.fromEntries(
    [...flat].filter(
      ([pid]) =>
        !(elimination && scores[pid]?.eliminated) && !meta?.banned?.[pid]
    )
  );

  // Cœur métier PUR (testé dans shared/round.test.ts).
  const round = scoreRound(
    q,
    answers,
    scores,
    activatedAt,
    STREAK_BONUS_PCT,
    cur?.pauses
  );
  const updates: Record<string, unknown> = {};
  for (const [pid, sc] of Object.entries(round.scores)) {
    scores[pid] = sc;
    updates[scorePath(sessionId, pid)] = sc;
    updates[playerRevealPath(sessionId, q.id, pid)] = round.reveals[pid];
  }
  if (elimination) {
    const fallen = eliminateAfterRound(
      q,
      answers,
      Object.keys(players),
      scores
    );
    for (const pid of fallen) {
      const prev = scores[pid] ?? { total: 0, streak: 0 };
      const sc: Score = { total: prev.total, streak: 0, eliminated: true };
      scores[pid] = sc;
      updates[scorePath(sessionId, pid)] = sc;
    }
  }
  if (round.correctChoice !== null) {
    updates[`${revealPath(sessionId, q.id)}/correct`] = round.correctChoice;
    if (q.type !== 'poll' && q.explanation?.trim()) {
      updates[`${revealPath(sessionId, q.id)}/explanation`] =
        q.explanation.trim();
    }
  }
  Object.assign(updates, standings(sessionId, scores, players, meta?.teams));
  updates[statePath(sessionId)] = 'LEADERBOARD';
  await hostWrite('closeQuestion', () => update(ref(db), updates));
}

/**
 * L'hôte accepte une réponse libre comptée fausse : elle rejoint les réponses
 * acceptées, et tous ceux qu'elle rend justes reçoivent leurs points. Rend le
 * quiz complété, pour que les statistiques et la revanche en tiennent compte.
 */
export async function acceptAnswer(
  sessionId: string,
  quiz: Quiz,
  index: number,
  choice: string
): Promise<Quiz> {
  const db = getDb();
  const old = quiz.questions[index];
  if (old?.type !== 'free_text') return quiz;
  const q = { ...old, acceptedAnswers: [...old.acceptedAnswers, choice] };
  const [stateSnap, ansSnap, scoresSnap, playersSnap, teamsSnap] =
    await Promise.all([
      get(ref(db, statePath(sessionId))),
      get(ref(db, answersQuestionPath(sessionId, q.id))),
      get(ref(db, scoresPath(sessionId))),
      get(ref(db, playersPath(sessionId))),
      get(ref(db, `${metaPath(sessionId)}/teams`)),
    ]);
  // Une fois la question suivante lancée, les séries ont continué sans elle.
  if (stateSnap.val() !== 'LEADERBOARD') return quiz;
  const scores = (scoresSnap.val() ?? {}) as Record<string, Score>;
  const players = (playersSnap.val() ?? {}) as Record<string, PlayerLite>;
  const right = new Set<string>();
  for (const shard of Object.values(
    (ansSnap.val() ?? {}) as Record<string, Record<string, AnswerNode>>
  ))
    for (const [pid, a] of Object.entries(shard))
      if (scores[pid] && isCorrect(q, a.choice)) right.add(pid);

  const updates: Record<string, unknown> = {};
  await Promise.all(
    [...right].map(async pid => {
      const path = playerRevealPath(sessionId, q.id, pid);
      const reveal = (await get(ref(db, path))).val() as PlayerReveal | null;
      const score = scores[pid];
      // Déjà juste, ou spectateur : rien à rendre.
      if (!reveal || reveal.correct || !score) return;
      const fixed = acceptLate(q, reveal, score, STREAK_BONUS_PCT);
      scores[pid] = fixed.score;
      updates[scorePath(sessionId, pid)] = fixed.score;
      updates[path] = fixed.reveal;
    })
  );
  Object.assign(
    updates,
    standings(sessionId, scores, players, teamsSnap.val() as Team[] | null)
  );
  await hostWrite('acceptAnswer', () => update(ref(db), updates));
  return {
    ...quiz,
    questions: quiz.questions.map((x, i) => (i === index ? q : x)),
  };
}

export async function endGame(sessionId: string, quiz?: Quiz): Promise<void> {
  addBreadcrumb('host', 'endGame');
  const user = await ensureAuth();
  const db = getDb();
  const [scoresSnap, playersSnap, metaSnap, answersSnap] = await Promise.all([
    get(ref(db, scoresPath(sessionId))),
    get(ref(db, playersPath(sessionId))),
    get(ref(db, metaPath(sessionId))),
    get(ref(db, `sessions/${sessionId}/answers`)),
  ]);
  const scores = (scoresSnap.val() ?? {}) as Record<string, Score>;
  const players = (playersSnap.val() ?? {}) as Record<string, PlayerLite>;
  const ranking = buildRanking(scores, players);
  const questionStats = quiz
    ? computeQuestionStats(quiz, answersSnap.val())
    : [];
  const finalUpdate: Record<string, unknown> = {
    [leaderboardPath(sessionId)]: ranking,
    [statePath(sessionId)]: 'PODIUM',
  };
  const teams = (metaSnap.val() as { teams?: Team[] } | null)?.teams;
  if (teams?.length) {
    finalUpdate[teamLeaderboardPath(sessionId)] = teamStandings(
      teams,
      scores,
      players
    );
  }
  await hostWrite('endGame', () => update(ref(db), finalUpdate));

  // Archive durable (best-effort) — Firestore chargé à la demande (chunk séparé).
  try {
    const { saveResult } = await import('./fs');
    await saveResult(sessionId, {
      sessionId,
      hostUid: user.uid,
      quizId: quiz?.id ?? null,
      quizTitle: quiz?.title ?? 'Quiz',
      finishedAt: Date.now(),
      playerCount: ranking.length,
      ranking,
      ...(questionStats.length ? { questionStats } : {}),
    });
  } catch (e) {
    log.error('[endGame] archivage Firestore échoué', { error: e });
  }
}

/** Stats par question (taux de réussite) à partir du nœud answers RTDB. */
function computeQuestionStats(
  quiz: Quiz,
  answersRaw: unknown
): { index: number; prompt: string; answered: number; correct: number }[] {
  const all = (answersRaw ?? {}) as Record<
    string,
    Record<string, Record<string, RoundAnswer>>
  >;
  return quiz.questions.map((q, index) => {
    // Dédup par joueur (1re réponse) à travers les shards de la question.
    const flat: Record<string, RoundAnswer> = {};
    for (const shard of Object.values(all[q.id] ?? {})) {
      for (const [pid, ans] of Object.entries(shard)) {
        if (!(pid in flat)) flat[pid] = ans;
      }
    }
    const { answered, correct } = tallyAnswers(q, flat);
    return { index, prompt: q.prompt, answered, correct };
  });
}

/* ---------- joueur ---------- */

/** Résout un PIN -> session + équipes (si mode équipe), avant de rejoindre. */
export async function lookupSession(
  pin: string
): Promise<{ sessionId: string; teams: Team[] | null }> {
  await ensureAuth(); // la lecture de pins/ exige désormais une session Auth (anti-bot)
  const db = getDb();
  const sid = (await get(ref(db, pinIndexPath(pin)))).val();
  if (!sid || typeof sid !== 'string') throw new AppError('err.pinInvalid');
  const [state, metaSnap] = await Promise.all([
    get(ref(db, statePath(sid))),
    get(ref(db, metaPath(sid))),
  ]);
  const meta = metaSnap.val() as {
    teams?: Team[];
    eliminationMode?: boolean;
  } | null;
  const refusal = joinRefusal(state.val(), meta?.eliminationMode === true);
  if (refusal) throw new AppError(refusal);
  return { sessionId: sid, teams: meta?.teams ?? null };
}

export async function joinSession(
  pin: string,
  pseudo: string,
  teamId?: string,
  avatar?: string
): Promise<{ sessionId: string; player: Player }> {
  const user = await ensureAuth();
  const db = getDb();
  const sid = (await get(ref(db, pinIndexPath(pin)))).val();
  if (!sid || typeof sid !== 'string') throw new AppError('err.pinInvalid');
  const [state, elimination, banned] = await Promise.all([
    get(ref(db, statePath(sid))),
    get(ref(db, `${metaPath(sid)}/eliminationMode`)),
    get(ref(db, `${metaPath(sid)}/banned/${user.uid}`)),
  ]);
  if (banned.exists()) throw new AppError('err.youAreBanned');
  const refusal = joinRefusal(state.val(), elimination.val() === true);
  if (refusal) throw new AppError(refusal);
  const playerRef = ref(db, playerPath(sid, user.uid));
  const player: Player = {
    pseudo,
    joinedAt: Date.now(),
    ...(teamId ? { teamId } : {}),
    ...(avatar ? { avatar } : {}),
  };
  await set(playerRef, player);
  // Présence : retire le joueur du lobby s'il se déconnecte. L'écran de jeu
  // prend ensuite le relais (`keepPlayerPresent`).
  void onDisconnect(playerRef).remove();
  // La jauge se lit APRÈS l'inscription : les Rules réservent `players` aux
  // participants, la lire avant échoue en « Permission denied » pour tout
  // nouveau joueur. Le compte inclut donc le joueur ; en trop, il se retire.
  // Même raison pour les pseudos : deux « Alice » seraient indiscernables au
  // classement. Le dernier arrivé cède la place.
  const all = await get(ref(db, playersPath(sid)));
  const name = normalizeFreeText(pseudo);
  const taken = Object.entries(
    (all.val() ?? {}) as Record<string, Player>
  ).some(
    ([pid, p]) => pid !== user.uid && normalizeFreeText(p.pseudo) === name
  );
  if (taken || all.size > MAX_PLAYERS) {
    await set(playerRef, null);
    throw new AppError(taken ? 'err.pseudoTaken' : 'err.gameFull');
  }
  return { sessionId: sid, player };
}

/**
 * Garde le joueur inscrit malgré les coupures réseau (téléphone verrouillé,
 * tunnel, changement d'antenne). À la déconnexion, le SERVEUR :
 *  - au salon, retire le joueur : l'hôte ne démarre pas avec des absents ;
 *  - en jeu, le garde et date son départ (`lastSeen`) : son nom, son équipe et
 *    son avatar servent encore au classement.
 * À chaque reconnexion, le joueur se réinscrit à l'identique, et `onRegistered`
 * le signale : les lectures réservées aux participants, refusées tant qu'il
 * n'était plus inscrit, sont à rouvrir. Rend la fonction d'arrêt.
 */
export function keepPlayerPresent(
  sessionId: string,
  uid: string,
  player: Player,
  onRegistered?: () => void
): () => void {
  const db = getDb();
  const playerRef = ref(db, playerPath(sessionId, uid));
  let connected = false;
  let registered = false;
  let state: string | null = null;
  let inLobby: boolean | null = null;
  let run = 0;

  const sync = async () => {
    const mine = ++run;
    if (!connected || !state) return;
    try {
      // Cet aller-retour fait aussi office de barrière : à la reconnexion,
      // `state` sort d'abord du cache ; une fois l'accusé reçu, il est à jour.
      await onDisconnect(playerRef).cancel();
      if (mine !== run || !state) return;
      if (!registered) {
        await set(playerRef, player);
        registered = true;
        onRegistered?.();
        if (mine !== run) return;
      }
      // APRÈS l'inscription : les Rules sont jugées dès l'armement, et dater le
      // départ d'un joueur absent de la salle est refusé.
      if (state === 'LOBBY') await onDisconnect(playerRef).remove();
      else
        await onDisconnect(ref(db, playerLastSeenPath(sessionId, uid))).set(
          serverTimestamp()
        );
    } catch (e) {
      // Refus attendu pour un joueur exclu ; l'écran de jeu le lui dit déjà.
      log.warn('[presence] réinscription refusée', { error: e });
    }
  };

  const offState = onValue(ref(db, statePath(sessionId)), snap => {
    state = snap.val() as string | null;
    // Seul le passage salon <-> jeu change la consigne : ne rien réécrire à
    // chaque question, multiplié par le nombre de joueurs.
    const lobby = state === null ? null : state === 'LOBBY';
    if (lobby === inLobby) return;
    inLobby = lobby;
    void sync();
  });
  const offConnected = onValue(ref(db, '.info/connected'), snap => {
    connected = snap.val() === true;
    if (!connected) registered = false;
    void sync();
  });
  return () => {
    run += 1;
    offState();
    offConnected();
  };
}

/**
 * Pause / reprise de la question courante. La pause bloque les réponses CÔTÉ
 * SERVEUR (rule `meta/paused !== true`) ; à la reprise, la fenêtre de réponse
 * est étendue de la durée de la pause (timeLimitMs += pauseMs), et la pause est
 * notée dans `current/pauses` pour que `closeQuestion` ne la compte pas dans le
 * temps de réponse. `now` : heure SERVEUR (`serverNow`), car `pausedAt` en est une.
 */
export async function pauseQuestion(
  sessionId: string,
  paused: boolean,
  now: number = Date.now()
): Promise<void> {
  const db = getDb();
  if (paused) {
    await update(ref(db, metaPath(sessionId)), {
      paused: true,
      pausedAt: serverTimestamp(),
    });
    return;
  }
  const [metaSnap, curSnap] = await Promise.all([
    get(ref(db, metaPath(sessionId))),
    get(ref(db, currentPath(sessionId))),
  ]);
  const pausedAt = (metaSnap.val() as { pausedAt?: number } | null)?.pausedAt;
  const timeLimitMs = (curSnap.val() as { timeLimitMs?: number } | null)
    ?.timeLimitMs;
  const pauseMs = pausedAt ? Math.max(0, Math.round(now - pausedAt)) : 0;
  const updates: Record<string, unknown> = {
    [`${metaPath(sessionId)}/paused`]: null,
    [`${metaPath(sessionId)}/pausedAt`]: null,
  };
  if (timeLimitMs && pauseMs > 0) {
    // Borne alignée sur la Rule current/timeLimitMs (≤ 1 h) : une pause très
    // longue ne doit pas faire rejeter la reprise par la validation.
    updates[`${currentPath(sessionId)}/timeLimitMs`] = Math.min(
      timeLimitMs + pauseMs,
      3_600_000
    );
    updates[`${currentPath(sessionId)}/pauses/${pausedAt}`] = pauseMs;
  }
  await update(ref(db), updates);
}

/** Re-pose la question courante : purge réponses + reveal, chrono repart à zéro. */
export async function replayQuestion(
  sessionId: string,
  quiz: Quiz,
  index: number
): Promise<void> {
  const db = getDb();
  const q = quiz.questions[index];
  if (!q) throw new AppError('err.noMoreQuestions');
  await hostWrite('replayQuestion', () =>
    update(ref(db), {
      [answersQuestionPath(sessionId, q.id)]: null,
      [revealPath(sessionId, q.id)]: null,
      [`${metaPath(sessionId)}/paused`]: null,
      [`${metaPath(sessionId)}/pausedAt`]: null,
      [currentPath(sessionId)]: {
        ...publicQuestionFields(q, index, quiz.questions.length),
        activatedAt: serverTimestamp(),
      },
      [statePath(sessionId)]: 'QUESTION_ACTIVE',
    })
  );
}

/**
 * Ferme définitivement la salle : supprime la session entière (rule host-delete
 * au niveau $sid) et libère le PIN. À appeler quand le host quitte le podium.
 */
export async function closeSession(
  sessionId: string,
  pin: string | null
): Promise<void> {
  const updates: Record<string, unknown> = { [sessionPath(sessionId)]: null };
  if (pin) updates[pinIndexPath(pin)] = null;
  await update(ref(getDb()), updates);
}

/**
 * Signale aux joueurs que l'hôte n'est plus là : c'est son écran qui fait avancer
 * la partie, et sans lui elle resterait figée sans un mot. Le SERVEUR date son
 * départ à la déconnexion ; quitter l'écran d'animation compte aussi. Rend la
 * fonction d'arrêt.
 */
export function keepHostPresent(sessionId: string): () => void {
  const leftRef = ref(getDb(), hostLeftAtPath(sessionId));
  let connected = false;
  const ignore = (e: unknown) =>
    // Attendu quand la salle vient d'être fermée : il n'y a plus rien à dater.
    log.warn('[presence] hôte non signalé', { error: e });
  const offConnected = onValue(ref(getDb(), '.info/connected'), snap => {
    connected = snap.val() === true;
    if (!connected) return;
    onDisconnect(leftRef).set(serverTimestamp()).catch(ignore);
    set(leftRef, null).catch(ignore);
  });
  // Un second onglet de l'hôte qui se ferme le dirait parti : on le dément.
  const offLeft = onValue(leftRef, snap => {
    if (snap.exists() && connected) set(leftRef, null).catch(ignore);
  });
  return () => {
    offConnected();
    offLeft();
    onDisconnect(leftRef).cancel().catch(ignore);
    set(leftRef, serverTimestamp()).catch(ignore);
  };
}

/** Le joueur s'en va pour de bon : au salon il disparaît, en jeu on ne l'attend plus. */
export async function leaveSession(sessionId: string): Promise<void> {
  const user = await ensureAuth();
  const db = getDb();
  const inLobby = (await get(ref(db, statePath(sessionId)))).val() === 'LOBBY';
  if (inLobby) await set(ref(db, playerPath(sessionId, user.uid)), null);
  else
    await set(
      ref(db, playerLastSeenPath(sessionId, user.uid)),
      serverTimestamp()
    );
}

/**
 * Exclut un joueur (host) : retire son nœud et le bannit (anti re-join). En
 * jeu, son score part avec lui, et les classements déjà affichés sont refaits.
 */
export async function kickPlayer(
  sessionId: string,
  uid: string
): Promise<void> {
  const db = getDb();
  const [scoresSnap, playersSnap, teamsSnap] = await Promise.all([
    get(ref(db, scoresPath(sessionId))),
    get(ref(db, playersPath(sessionId))),
    get(ref(db, `${metaPath(sessionId)}/teams`)),
  ]);
  const scores = (scoresSnap.val() ?? {}) as Record<string, Score>;
  const players = (playersSnap.val() ?? {}) as Record<string, PlayerLite>;
  const scored = Object.keys(scores).length > 0;
  delete scores[uid];
  delete players[uid];
  await update(ref(db), {
    [playerPath(sessionId, uid)]: null,
    [scorePath(sessionId, uid)]: null,
    [`${metaPath(sessionId)}/banned/${uid}`]: true,
    ...(scored
      ? standings(sessionId, scores, players, teamsSnap.val() as Team[] | null)
      : {}),
  });
}

/** Saute la question courante sans la scorer : passe à la suivante (ou au podium). */
export async function skipQuestion(
  sessionId: string,
  quiz: Quiz,
  index: number
): Promise<void> {
  if (index + 1 < quiz.questions.length)
    await nextQuestion(sessionId, quiz, index + 1);
  else await endGame(sessionId, quiz);
}

/** Revanche : remet la session en LOBBY, purge la partie, garde PIN et joueurs présents. */
export async function restartSession(
  sessionId: string,
  quiz: Quiz
): Promise<void> {
  const db = getDb();
  const updates: Record<string, unknown> = {
    [statePath(sessionId)]: 'LOBBY',
    [currentPath(sessionId)]: null,
    [scoresPath(sessionId)]: null,
    [leaderboardPath(sessionId)]: null,
    [teamLeaderboardPath(sessionId)]: null,
  };
  // Les joueurs partis en cours de partie ne reviennent pas au salon d'office :
  // s'ils sont encore là, leur reconnexion les y réinscrit.
  const players = ((await get(ref(db, playersPath(sessionId)))).val() ??
    {}) as Record<string, Player>;
  for (const [uid, p] of Object.entries(players)) {
    if (p.lastSeen) updates[playerPath(sessionId, uid)] = null;
  }
  // Purge réponses + reveal de CHAQUE question (sinon !data.exists() rebloque).
  for (const q of quiz.questions) {
    updates[answersQuestionPath(sessionId, q.id)] = null;
    updates[revealPath(sessionId, q.id)] = null;
  }
  await hostWrite('restartSession', () => update(ref(db), updates));
}

/**
 * Réaction emoji : UN nœud par joueur (`reactions/{uid}`), écrasé à chaque
 * envoi. Les Rules imposent un cooldown de 800 ms par joueur (anti-flood
 * côté serveur, en plus du throttle client).
 */
export async function sendReaction(
  sessionId: string,
  emoji: string
): Promise<void> {
  const user = await ensureAuth();
  await set(ref(getDb(), `${reactionsPath(sessionId)}/${user.uid}`), {
    emoji,
    ts: serverTimestamp(),
  });
}

/** Soumission de réponse — écriture RTDB directe {choice, serverTs} (D2/D3). */
export async function submitAnswer(
  sessionId: string,
  questionId: string,
  choice: string
): Promise<void> {
  addBreadcrumb('answer', questionId);
  const user = await ensureAuth();
  await set(ref(getDb(), answerPath(sessionId, questionId, user.uid)), {
    choice,
    serverTs: serverTimestamp(),
  });
}
