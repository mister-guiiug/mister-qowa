/**
 * Abonnements RTDB ÉTROITS (D12) : le joueur n'écoute que `state`, `current`,
 * son score, son reveal et le top du leaderboard — JAMAIS l'arbre complet
 * (`players` à 1000 entrées). L'arbre joueurs est réservé au host.
 */
import { useEffect, useMemo, useState } from 'react';
import { onValue, onChildAdded, onChildChanged, ref } from 'firebase/database';
import { getDb } from '../firebase/app';
import {
  statePath,
  currentPath,
  scorePath,
  scoresPath,
  leaderboardPath,
  playersPath,
  playerRevealPath,
  revealPath,
  metaPath,
  hostLeftAtPath,
  answersQuestionPath,
  reactionsPath,
  teamLeaderboardPath,
} from '@shared/paths';
import type { GameState } from '@shared/gameState';
import type { TeamStanding } from '@shared/teams';
import type {
  PublicQuestion,
  Score,
  LeaderboardEntry,
  Player,
  PlayerReveal,
} from '@shared/contracts';
import { useT } from '../i18n';
import { optionsIn } from '../lib/labels';
import { reportError } from '../lib/report';

/** Laisse le temps à la réinscription avant de croire à un vrai refus. */
const DENIED_GRACE_MS = 5000;

/**
 * `inscription` : numéro de l'inscription du joueur (`keepPlayerPresent`), pour
 * les nœuds que les Rules réservent aux participants. À la reconnexion, le SDK
 * relance ses écoutes AVANT que le joueur soit réinscrit ; refusées, elles sont
 * abandonnées pour de bon. Chaque nouvelle inscription les rouvre donc.
 */
function useRtdbValue<T>(
  path: string | null,
  inscription?: number
): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  // Changement de chemin (ou passage à null) : on repart d'une valeur vide
  // pendant le rendu, plutôt que par un setState synchrone dans l'effet. Effet
  // de bord bienvenu : plus de valeur héritée du chemin précédent affichée en
  // attendant le premier snapshot du nouveau.
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setValue(undefined);
  }
  useEffect(() => {
    if (!path) return;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const off = onValue(
      ref(getDb(), path),
      snap => {
        setValue((snap.val() ?? undefined) as T | undefined);
      },
      err => {
        // Permission/réseau : on route vers le reporter (console + breadcrumbs).
        const report = () => reportError(err, { type: 'rtdb', path });
        if (inscription === undefined) report();
        else grace = setTimeout(report, DENIED_GRACE_MS);
      }
    );
    return () => {
      clearTimeout(grace);
      off();
    };
  }, [path, inscription]);
  return value;
}

function asArray<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v.filter(Boolean) as T[];
  if (v && typeof v === 'object') return Object.values(v as Record<string, T>);
  return [];
}

export interface PlayerView {
  state: GameState | undefined;
  current: PublicQuestion | undefined;
  score: Score | undefined;
  reveal: PlayerReveal | undefined;
  /** Bonne réponse publiée (choix gagnant) — lisible après clôture. */
  correctChoice: string | undefined;
  /** Explication de la bonne réponse (publiée à la clôture si présente). */
  explanation: string | undefined;
  /** Le joueur a-t-il été exclu par le host ? */
  kicked: boolean;
  /** Question en pause (réponses bloquées côté serveur). */
  paused: boolean;
  /** L'hôte n'est plus à son écran : la partie n'avance plus. */
  hostAway: boolean;
  leaderboard: LeaderboardEntry[];
}

/** Recharger sa page n'est pas partir : on laisse à l'hôte le temps de revenir. */
const HOST_AWAY_GRACE_MS = 3000;

function useHostAway(sessionId: string | null): boolean {
  const leftAt = useRtdbValue<number>(
    sessionId ? hostLeftAtPath(sessionId) : null
  );
  const [confirmed, setConfirmed] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (leftAt === undefined) return;
    const id = setTimeout(() => setConfirmed(leftAt), HOST_AWAY_GRACE_MS);
    return () => clearTimeout(id);
  }, [leftAt]);
  return leftAt !== undefined && confirmed === leftAt;
}

/** La question en cours, « Vrai / Faux » traduits dans la langue de l'écran. */
function useCurrentQuestion(
  sessionId: string | null
): PublicQuestion | undefined {
  const t = useT();
  const raw = useRtdbValue<PublicQuestion>(
    sessionId ? currentPath(sessionId) : null
  );
  return useMemo(() => raw && optionsIn(raw, t), [raw, t]);
}

export function usePlayerView(
  sessionId: string | null,
  uid: string | null,
  inscription: number
): PlayerView {
  const state = useRtdbValue<GameState>(
    sessionId ? statePath(sessionId) : null
  );
  const current = useCurrentQuestion(sessionId);
  const score = useRtdbValue<Score>(
    sessionId && uid ? scorePath(sessionId, uid) : null,
    inscription
  );
  const leaderboardRaw = useRtdbValue<unknown>(
    sessionId ? leaderboardPath(sessionId) : null,
    inscription
  );
  const reveal = useRtdbValue<PlayerReveal>(
    sessionId && uid && current
      ? playerRevealPath(sessionId, current.questionId, uid)
      : null
  );
  const correctChoice = useRtdbValue<string>(
    sessionId && current
      ? `${revealPath(sessionId, current.questionId)}/correct`
      : null
  );
  const explanation = useRtdbValue<string>(
    sessionId && current
      ? `${revealPath(sessionId, current.questionId)}/explanation`
      : null
  );
  const kicked = useRtdbValue<boolean>(
    sessionId && uid ? `${metaPath(sessionId)}/banned/${uid}` : null
  );
  const paused = useRtdbValue<boolean>(
    sessionId ? `${metaPath(sessionId)}/paused` : null
  );
  const hostAway = useHostAway(sessionId);
  return {
    state,
    current,
    score,
    reveal,
    correctChoice,
    explanation,
    kicked: kicked === true,
    hostAway,
    paused: paused === true,
    leaderboard: asArray<LeaderboardEntry>(leaderboardRaw),
  };
}

export interface HostView {
  state: GameState | undefined;
  current: PublicQuestion | undefined;
  players: Record<string, Player>;
  playerCount: number;
  /** Scores live (host) — sert au mode élimination (survivants). */
  scores: Record<string, Score>;
  /** Question en pause. */
  paused: boolean;
  /** Partie en mode élimination. */
  eliminationMode: boolean;
  leaderboard: LeaderboardEntry[];
}

export function useHostView(sessionId: string | null): HostView {
  const state = useRtdbValue<GameState>(
    sessionId ? statePath(sessionId) : null
  );
  const current = useCurrentQuestion(sessionId);
  const players = useRtdbValue<Record<string, Player>>(
    sessionId ? playersPath(sessionId) : null
  );
  const scores = useRtdbValue<Record<string, Score>>(
    sessionId ? scoresPath(sessionId) : null
  );
  const paused = useRtdbValue<boolean>(
    sessionId ? `${metaPath(sessionId)}/paused` : null
  );
  const eliminationMode = useRtdbValue<boolean>(
    sessionId ? `${metaPath(sessionId)}/eliminationMode` : null
  );
  const leaderboardRaw = useRtdbValue<unknown>(
    sessionId ? leaderboardPath(sessionId) : null
  );
  return {
    state,
    current,
    players: players ?? {},
    playerCount: players ? Object.keys(players).length : 0,
    scores: scores ?? {},
    paused: paused === true,
    eliminationMode: eliminationMode === true,
    leaderboard: asArray<LeaderboardEntry>(leaderboardRaw),
  };
}

/**
 * Champs `meta` nécessaires à la REPRISE host quand le quiz local est perdu
 * (store vidé / autre onglet) : on reconstruit `hostQuiz` depuis la bibliothèque
 * locale via `quizId`, et on restaure le `pin`. Lecture de feuilles publiques.
 */
export function useSessionMeta(sessionId: string | null): {
  quizId: string | undefined;
  pin: string | undefined;
  hostUid: string | undefined;
} {
  const quizId = useRtdbValue<string>(
    sessionId ? `${metaPath(sessionId)}/quizId` : null
  );
  const pin = useRtdbValue<string>(
    sessionId ? `${metaPath(sessionId)}/pin` : null
  );
  const hostUid = useRtdbValue<string>(
    sessionId ? `${metaPath(sessionId)}/hostUid` : null
  );
  return { quizId, pin, hostUid };
}

/** Bonne réponse et explication, publiées par l'hôte à la clôture seulement. */
export function usePublishedAnswer(
  sessionId: string | null,
  questionId: string | null
): { correct: string | undefined; explanation: string | undefined } {
  const base =
    sessionId && questionId ? revealPath(sessionId, questionId) : null;
  return {
    correct: useRtdbValue<string>(base && `${base}/correct`),
    explanation: useRtdbValue<string>(base && `${base}/explanation`),
  };
}

export interface AnswerStats {
  count: number;
  byChoice: Record<string, number>;
  /** Joueurs ayant répondu. */
  uids: string[];
  /** Ce que chacun a répondu, dans l'ordre de `uids`. */
  choices: string[];
}

const NO_ANSWERS: AnswerStats = {
  count: 0,
  byChoice: {},
  uids: [],
  choices: [],
};

/** Stats de réponses de la question courante (HOST uniquement — lit /answers). */
export function useAnswerStats(
  sessionId: string | null,
  questionId: string | null
): AnswerStats {
  const [stats, setStats] = useState(NO_ANSWERS);
  // Remise à zéro pendant le rendu au changement de question (cf. useRtdbValue).
  const statsKey = `${sessionId ?? ''}#${questionId ?? ''}`;
  const [lastStatsKey, setLastStatsKey] = useState(statsKey);
  if (statsKey !== lastStatsKey) {
    setLastStatsKey(statsKey);
    setStats(NO_ANSWERS);
  }
  useEffect(() => {
    if (!sessionId || !questionId) return;
    const off = onValue(
      ref(getDb(), answersQuestionPath(sessionId, questionId)),
      snap => {
        const shards = (snap.val() ?? {}) as Record<
          string,
          Record<string, { choice: string }>
        >;
        const byChoice: Record<string, number> = {};
        const seen = new Map<string, string>();
        for (const shard of Object.values(shards)) {
          for (const [pid, a] of Object.entries(shard)) {
            if (seen.has(pid)) continue;
            seen.set(pid, a.choice);
            byChoice[a.choice] = (byChoice[a.choice] ?? 0) + 1;
          }
        }
        setStats({
          count: seen.size,
          byChoice,
          uids: [...seen.keys()],
          choices: [...seen.values()],
        });
      },
      err => reportError(err, { type: 'rtdb', path: 'answers' })
    );
    return () => off();
  }, [sessionId, questionId]);
  return stats;
}

/** Classement par équipe (mode équipe ; vide en mode individuel). */
export function useTeamLeaderboard(
  sessionId: string | null,
  inscription?: number
): TeamStanding[] {
  const raw = useRtdbValue<unknown>(
    sessionId ? teamLeaderboardPath(sessionId) : null,
    inscription
  );
  return asArray<TeamStanding>(raw);
}

/** Flux de réactions emoji éphémères (live). */
export function useReactions(
  sessionId: string | null,
  inscription?: number
): { id: number; emoji: string }[] {
  const [items, setItems] = useState<{ id: number; emoji: string }[]>([]);
  // Remise à zéro pendant le rendu quand l'écoute repart (cf. useRtdbValue).
  const listenKey = `${sessionId ?? ''}#${inscription ?? ''}`;
  const [lastListenKey, setLastListenKey] = useState(listenKey);
  if (listenKey !== lastListenKey) {
    setLastListenKey(listenKey);
    setItems([]);
  }
  useEffect(() => {
    if (!sessionId) return;
    let counter = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    // 1 nœud par joueur : un nouvel envoi est un onChildAdded (1re fois) OU un
    // onChildChanged (ré-réaction, le nœud existe déjà) → on anime les deux.
    const float = (snap: { val: () => unknown }) => {
      const v = snap.val() as { emoji?: string; ts?: number } | null;
      if (!v?.emoji) return;
      if (v.ts && Date.now() - v.ts > 6000) return; // ignore les anciennes au montage
      const id = ++counter;
      setItems(cur => [...cur, { id, emoji: v.emoji as string }]);
      timers.push(
        setTimeout(() => setItems(cur => cur.filter(x => x.id !== id)), 3500)
      );
    };
    const node = ref(getDb(), reactionsPath(sessionId));
    const offAdd = onChildAdded(node, float);
    const offChange = onChildChanged(node, float);
    return () => {
      offAdd();
      offChange();
      timers.forEach(clearTimeout);
    };
  }, [sessionId, inscription]);
  return items;
}
