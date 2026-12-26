import { useState, useEffect } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import {
  Share2,
  SkipForward,
  RefreshCw,
  Pause,
  Play,
  Projector,
  RotateCcw,
} from 'lucide-react';
import { Screen, Button, Spinner } from '../lib/ui';
import {
  useHostView,
  useAnswerStats,
  useReactions,
  useTeamLeaderboard,
  useSessionMeta,
} from '../hooks/useGameSubscription';
import {
  useServerOffset,
  useRtdbPresence,
  serverNow,
} from '../hooks/useServerTime';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { feedback } from '../lib/feedback';
import { PlayerChips, PlayersPanel } from '../components/PlayersPanel';
import { FreeAnswers } from '../components/FreeAnswers';
import { AnswerDistribution } from '../components/AnswerDistribution';
import { answerStyle } from '../components/answerStyles';
import { JoinQr } from '../components/JoinQr';
import { useGameStore } from '../store/gameStore';
import { useQuizLibrary } from '../store/quizStore';
import {
  nextQuestion,
  openQuestion,
  closeQuestion,
  endGame,
  sendReaction,
  skipQuestion,
  restartSession,
  acceptAnswer,
  closeSession,
  keepHostPresent,
  kickPlayer,
  pauseQuestion,
  replayQuestion,
} from '../firebase/api';
import {
  shareOrCopy,
  currentAppUrl,
  type ShareResult,
} from '@mister-guiiug/dev-pwa-config/share';
import { useWakeLock } from '@mister-guiiug/dev-pwa-config/react/use-wake-lock';
import { everyoneAnswered } from '@shared/round';
import { shareInfoKey } from '../lib/shareFeedback';
import { FloatingReactions, ReactionBar } from '../components/Reactions';
import { TeamLeaderboard } from '../components/TeamLeaderboard';
import { PinBadge } from '../components/PinBadge';
import { GetReady } from '../components/GetReady';
import { Countdown } from '../components/Countdown';
import { TimerBar } from '../components/TimerBar';
import { Leaderboard } from '../components/Leaderboard';
import { Podium } from '../components/Podium';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { COUNTDOWN_MS } from '@shared/gameState';
import { useErr, useT } from '../i18n';

/**
 * Tout le monde a répondu : le temps de lire « 3/3 ont répondu », et pour un
 * joueur dont le réseau vacille de revenir, avant de clore.
 */
const ALL_ANSWERED_MS = 1000;

export function Host() {
  const t = useT();
  const err = useErr();
  const { sessionId } = useParams();
  const nav = useNavigate();
  const pin = useGameStore(s => s.pin);
  const quiz = useGameStore(s => s.hostQuiz);
  const reset = useGameStore(s => s.reset);
  const setHost = useGameStore(s => s.setHost);
  const {
    state,
    current,
    players,
    playerCount,
    scores,
    paused,
    eliminationMode,
    leaderboard,
  } = useHostView(sessionId ?? null);
  const eliminatedCount = Object.values(scores).filter(
    s => s.eliminated
  ).length;
  const survivors = Math.max(0, playerCount - eliminatedCount);
  const { busy, error, setError, run: act } = useAsyncAction();
  const [waitedTooLong, setWaitedTooLong] = useState(false);
  const [quizLost, setQuizLost] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const { quizId: metaQuizId, pin: metaPin } = useSessionMeta(
    sessionId ?? null
  );
  const offset = useServerOffset();
  // Publie `.info/connected` pour le bandeau du shell (cet écran a déjà payé le SDK).
  useRtdbPresence();
  // TOUTE commande d'animation est une écriture RTDB. Hors ligne, le SDK ne
  // rejette pas : il met en attente et la promesse ne se règle JAMAIS — le
  // `busy` de `useAsyncAction` resterait à `true` pour l'éternité. On refuse
  // donc d'entrer dans cette file. Partager le lien / les résultats reste
  // possible : c'est du presse-papiers, pas du réseau.
  const guard = useNetworkGuard();
  const stats = useAnswerStats(sessionId ?? null, current?.questionId ?? null);
  const reactions = useReactions(sessionId ?? null);
  const teamStandings = useTeamLeaderboard(sessionId ?? null);

  useEffect(() => {
    if (sessionId && state) return keepHostPresent(sessionId);
    // Seule compte l'EXISTENCE de la salle, pas l'étape de la partie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, !state]);

  // Un écran d'hôte qui s'éteint gèle la partie : c'est lui qui la fait avancer.
  useWakeLock(!!state && state !== 'PODIUM');

  const allAnswered = everyoneAnswered(players, scores, stats.uids);

  // « 3, 2, 1 » écoulés : la question est posée.
  useEffect(() => {
    if (state !== 'QUESTION_COUNTDOWN' || !current || !quiz || !sessionId)
      return;
    // Coupé du réseau pendant le décompte : on la pose au retour.
    if (!guard.allowed) return;
    const ms = current.activatedAt + COUNTDOWN_MS - serverNow(offset);
    const id = setTimeout(
      () =>
        openQuestion(sessionId, quiz, current.index).catch(e =>
          setError(err(e))
        ),
      Math.min(COUNTDOWN_MS, Math.max(0, ms))
    );
    return () => clearTimeout(id);
    // deps volontairement primitives, comme pour l'auto-clôture ci-dessous
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state,
    current?.questionId,
    current?.activatedAt,
    current?.index,
    quiz,
    sessionId,
    offset,
    guard.allowed,
    setError,
  ]);

  // Auto-clôture quand le compte à rebours atteint 0, ou dès que tout le monde a
  // répondu (closeQuestion est idempotent). UN SEUL minuteur pour les deux.
  // Deps exhaustives (activatedAt/timeLimitMs/index) + erreurs remontées.
  // En pause : on n'arme pas le timer (la reprise étend timeLimitMs → ré-armement).
  useEffect(() => {
    if (state !== 'QUESTION_ACTIVE' || !current || !quiz || !sessionId) return;
    if (paused) return;
    const ms = current.activatedAt + current.timeLimitMs - serverNow(offset);
    const id = setTimeout(
      () =>
        closeQuestion(sessionId, quiz, current.index).catch(e =>
          setError(err(e))
        ),
      allAnswered
        ? Math.min(ALL_ANSWERED_MS, Math.max(0, ms) + 400)
        : Math.max(0, ms) + 400
    );
    return () => clearTimeout(id);
    // deps volontairement primitives (pas l'objet `current` qui change à chaque snapshot)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state,
    paused,
    current?.questionId,
    current?.activatedAt,
    current?.timeLimitMs,
    current?.index,
    allAnswered,
    quiz,
    sessionId,
    offset,
    setError,
  ]);

  // Session injoignable après un délai : on ne reste pas bloqué sur le spinner.
  // L'état ne porte que le dépassement du délai ; la remise à zéro se fait
  // pendant le rendu (motif recommandé) et la condition d'affichage est dérivée.
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    setWaitedTooLong(false);
  }
  const notFound = !state && waitedTooLong;

  useEffect(() => {
    if (state) return;
    const id = setTimeout(() => setWaitedTooLong(true), 8000);
    return () => clearTimeout(id);
  }, [state]);

  // Reprise host : l'état existe (RTDB) mais le quiz local est perdu (store vidé
  // ou autre onglet). On le reconstruit depuis la bibliothèque locale via
  // meta.quizId (jamais depuis RTDB — aucune réponse exposée) ; à défaut, on
  // signale une salle non récupérable sur cet appareil plutôt qu'un gel muet.
  //
  // `set-state-in-effect` est désactivé sciemment : cet effet synchronise React
  // avec deux systèmes externes (l'état RTDB et la bibliothèque locale), ce qui
  // est exactement son rôle. La reconstruction n'est pas dérivable du rendu :
  // elle écrit dans le store `setHost`.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (quiz || !state || !sessionId || !metaQuizId || !metaPin) return;
    const found = useQuizLibrary.getState().get(metaQuizId);
    if (found) {
      setHost({ sessionId, pin: metaPin, quiz: found });
      setQuizLost(false);
    } else {
      setQuizLost(true);
    }
  }, [quiz, state, sessionId, metaQuizId, metaPin, setHost]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Fanfare au podium (host).
  useEffect(() => {
    if (state === 'PODIUM') feedback.finish();
  }, [state]);

  // Ambiance sonore pendant la question (coupée en pause, à la clôture, au démontage).
  useEffect(() => {
    if (state !== 'QUESTION_ACTIVE' || !current || paused) {
      feedback.ambient.stop();
      return;
    }
    const remaining =
      current.activatedAt + current.timeLimitMs - serverNow(offset);
    feedback.ambient.start(Math.max(0, remaining));
    return () => feedback.ambient.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state,
    paused,
    current?.questionId,
    current?.activatedAt,
    current?.timeLimitMs,
    offset,
  ]);

  if (!sessionId) return <Navigate to="/" replace />;
  if (!state)
    return (
      <Screen className="justify-center">
        {notFound ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="font-display text-2xl">{t('common.notFound')}</p>
            <p className="text-white/60">{t('common.sessionGone')}</p>
            <Button
              variant="ghost"
              onClick={() => {
                reset();
                nav('/');
              }}
            >
              {t('common.toHome')}
            </Button>
          </div>
        ) : (
          <Spinner label={t('host.connecting')} />
        )}
      </Screen>
    );

  // L'état existe mais le quiz local est perdu : reprise en cours (spinner) ou,
  // si le quiz n'est pas dans la bibliothèque de cet appareil, écran dédié pour
  // clôturer la salle — au lieu d'une partie gelée pour tous les joueurs.
  if (!quiz)
    return (
      <Screen className="justify-center">
        {quizLost ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="font-display text-2xl">{t('host.quizLostTitle')}</p>
            <p className="max-w-sm text-white/60">{t('host.quizLostBody')}</p>
            <Button
              variant="danger"
              onClick={() => {
                closeSession(sessionId, metaPin ?? pin).catch(() => undefined);
                reset();
                nav('/');
              }}
            >
              {t('host.closeRoom')}
            </Button>
          </div>
        ) : (
          <Spinner label={t('host.connecting')} />
        )}
      </Screen>
    );

  const kick = (puid: string) => void act(() => kickPlayer(sessionId, puid));
  // Un joueur exclu après avoir répondu ne compte plus parmi les réponses.
  const answered = stats.uids.filter(id => players[id]).length;
  const isLast = current ? current.index >= current.total - 1 : false;
  const curQ = quiz && current ? quiz.questions[current.index] : undefined;
  const correctId =
    curQ?.type === 'multiple_choice'
      ? curQ.correctOptionId
      : curQ?.type === 'true_false'
        ? curQ.correct
          ? 'true'
          : 'false'
        : undefined;
  const joinUrl = pin ? `${currentAppUrl()}#/join?pin=${pin}` : '';

  // `shareInfoKey` décide QUOI dire ; l'i18n décide COMMENT. Annuler ne dit
  // plus rien — avant la migration, fermer la feuille de partage affichait
  // « Partage indisponible » à quelqu'un qui avait simplement changé d'avis.
  const flash = (r: ShareResult) => {
    const key = shareInfoKey(r);
    setInfo(key ? t(key) : null);
  };
  const invite = () =>
    shareOrCopy({
      title: 'Mister Qowa',
      text: t('host.inviteText'),
      url: joinUrl,
    }).then(flash);
  // Une fenêtre à part, à glisser sur la télé. Nommée : un second clic la
  // retrouve au lieu d'en ouvrir une autre.
  const project = () => {
    const opened = window.open(
      `${currentAppUrl()}#/screen/${sessionId}`,
      'mister-qowa-screen',
      'popup,width=1280,height=720'
    );
    opened?.focus();
    setInfo(opened ? null : t('host.screenBlocked'));
  };
  // Pas sur téléphone : la fenêtre y prendrait la place de celle de l'hôte, qui
  // fait avancer la partie.
  const projectButton = (
    <Button full variant="ghost" className="max-sm:hidden" onClick={project}>
      <Projector className="size-4" /> {t('host.projectScreen')}
    </Button>
  );
  const shareResult = () => {
    const top = leaderboard
      .slice(0, 3)
      .map((e, i) => `${i + 1}. ${e.pseudo} (${e.total})`)
      .join('\n');
    return shareOrCopy({
      title: t('host.resultTitle'),
      text: `🏆 ${t('host.resultTitle')}\n${top}`,
    }).then(flash);
  };

  return (
    <Screen>
      <FloatingReactions items={reactions} />
      {error ? (
        <p className="mb-4 rounded-xl bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
          {error}
        </p>
      ) : null}
      {guard.reason ? (
        <p
          role="status"
          className="mb-4 rounded-xl bg-amber-500/20 px-4 py-2 text-center text-sm text-amber-100"
        >
          {guard.reason}
        </p>
      ) : null}
      {info ? (
        <p className="mb-4 rounded-xl bg-white/10 px-4 py-2 text-center text-sm text-white/80">
          {info}
        </p>
      ) : null}

      {state === 'LOBBY' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 sm:gap-8">
          {pin ? <PinBadge pin={pin} /> : null}
          {pin ? (
            <div className="rounded-2xl bg-white p-3">
              <JoinQr url={joinUrl} />
            </div>
          ) : null}
          <p className="text-white/70">
            {t('host.playersConnected', { n: playerCount })}
          </p>
          <PlayerChips players={players} onKick={kick} />
          <div className="flex w-full flex-col gap-2">
            {pin ? (
              <Button full variant="ghost" onClick={() => void invite()}>
                <Share2 className="size-4" /> {t('host.invite')}
              </Button>
            ) : null}
            {projectButton}
            <Button
              full
              disabled={busy || playerCount === 0 || !quiz}
              {...guard.disabledProps}
              onClick={guard.wrap(
                () => quiz && act(() => nextQuestion(sessionId, quiz, 0))
              )}
            >
              {t('host.start')}
            </Button>
          </div>
        </div>
      ) : null}

      {state === 'QUESTION_COUNTDOWN' && current ? (
        <GetReady current={current} />
      ) : null}

      {state === 'QUESTION_ACTIVE' && current ? (
        <div className="flex flex-1 flex-col gap-4 sm:gap-6">
          <div className="flex items-center justify-between text-white/60">
            <span>
              {t('common.questionN', {
                n: current.index + 1,
                total: current.total,
              })}
            </span>
            {paused ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-1 font-display text-amber-200">
                <Pause className="size-4" /> {t('host.pause')}
              </span>
            ) : (
              <Countdown endsAt={current.activatedAt + current.timeLimitMs} />
            )}
          </div>
          {!paused ? (
            <TimerBar
              endsAt={current.activatedAt + current.timeLimitMs}
              timeLimitMs={current.timeLimitMs}
              offset={offset}
            />
          ) : null}
          <h2 className="font-display text-xl text-pretty sm:text-2xl">
            {current.prompt}
          </h2>
          {current.mediaUrl ? (
            <div className="h-48 w-full overflow-hidden rounded-2xl bg-white/5">
              <img
                src={current.mediaUrl}
                alt={current.mediaAlt ?? ''}
                decoding="async"
                className="h-full w-full object-contain"
              />
            </div>
          ) : null}
          {current.options ? (
            <ul className="grid grid-cols-2 gap-2">
              {current.options.map((o, i) => {
                const { bg, fg, Icon } = answerStyle(i);
                return (
                  <li
                    key={o.id}
                    className={`flex items-center gap-2 rounded-xl p-3 font-bold ${bg} ${fg}`}
                  >
                    <Icon className="size-5 shrink-0" />
                    <span className="min-w-0 hyphens-auto break-words">
                      {o.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p className="text-center text-white/70">
            {t('host.answered', { count: answered, total: playerCount })}
            {eliminationMode ? t('host.inPlaySuffix', { n: survivors }) : ''}
          </p>
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <Button
                full
                compact
                variant="ghost"
                disabled={busy}
                {...guard.disabledProps}
                onClick={guard.wrap(() =>
                  act(() =>
                    pauseQuestion(sessionId, !paused, serverNow(offset))
                  )
                )}
              >
                {paused ? (
                  <>
                    <Play className="size-4" /> {t('host.resume')}
                  </>
                ) : (
                  <>
                    <Pause className="size-4" /> {t('host.pause')}
                  </>
                )}
              </Button>
              <Button
                full
                compact
                variant="ghost"
                disabled={busy || !quiz}
                {...guard.disabledProps}
                onClick={guard.wrap(
                  () =>
                    quiz &&
                    act(() => replayQuestion(sessionId, quiz, current.index))
                )}
              >
                <RotateCcw className="size-4" /> {t('host.replay')}
              </Button>
            </div>
            <div className="flex gap-2">
              <Button
                full
                compact
                variant="ghost"
                disabled={busy || !quiz}
                {...guard.disabledProps}
                onClick={guard.wrap(
                  () =>
                    quiz &&
                    act(() => skipQuestion(sessionId, quiz, current.index))
                )}
              >
                <SkipForward className="size-4" /> {t('host.skip')}
              </Button>
              <Button
                full
                compact
                variant="danger"
                disabled={busy || !quiz}
                {...guard.disabledProps}
                onClick={guard.wrap(
                  () =>
                    quiz &&
                    act(() => closeQuestion(sessionId, quiz, current.index))
                )}
              >
                {t('host.closeNow')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {state === 'LEADERBOARD' ? (
        <div className="flex flex-1 flex-col gap-6">
          <h2 className="text-center font-display text-2xl">
            {t('host.leaderboardTitle')}
          </h2>
          {teamStandings.length ? (
            <TeamLeaderboard standings={teamStandings} />
          ) : null}
          {current?.options ? (
            <AnswerDistribution
              options={current.options}
              byChoice={stats.byChoice}
              total={stats.count}
              correctId={correctId}
            />
          ) : null}
          {curQ?.type === 'free_text' && current ? (
            <FreeAnswers
              question={curQ}
              answers={stats.choices}
              disabled={busy || !guard.allowed}
              onAccept={text =>
                void act(async () => {
                  const fixed = await acceptAnswer(
                    sessionId,
                    quiz,
                    current.index,
                    text
                  );
                  setHost({
                    sessionId,
                    pin: pin ?? metaPin ?? '',
                    quiz: fixed,
                  });
                })
              }
            />
          ) : null}
          {eliminationMode ? (
            <p className="text-center text-white/70">
              {t('host.survivorsLine', { n: survivors })}
            </p>
          ) : null}
          <Leaderboard entries={leaderboard} />
          <div className="mt-auto flex flex-col gap-2">
            {!isLast && !(eliminationMode && survivors <= 1) ? (
              <Button
                full
                disabled={busy || !quiz || !current}
                {...guard.disabledProps}
                onClick={guard.wrap(
                  () =>
                    quiz &&
                    current &&
                    act(() => nextQuestion(sessionId, quiz, current.index + 1))
                )}
              >
                {t('host.nextQuestion')}
              </Button>
            ) : null}
            <Button
              full
              variant={isLast ? 'primary' : 'ghost'}
              disabled={busy}
              {...guard.disabledProps}
              onClick={guard.wrap(() =>
                act(() => endGame(sessionId, quiz ?? undefined))
              )}
            >
              {t('host.endPodium')}
            </Button>
            {projectButton}
          </div>
        </div>
      ) : null}

      {state === 'PODIUM' ? (
        <div className="flex flex-1 flex-col justify-center gap-8">
          <h2 className="text-center font-display text-3xl">
            {t('host.podiumTitle')}
          </h2>
          {teamStandings.length ? (
            <TeamLeaderboard standings={teamStandings} />
          ) : null}
          <Podium entries={leaderboard} />
          <div className="flex flex-col gap-2">
            <Button
              full
              disabled={busy || !quiz}
              {...guard.disabledProps}
              onClick={guard.wrap(
                () => quiz && act(() => restartSession(sessionId, quiz))
              )}
            >
              <RefreshCw className="size-4" /> {t('host.replayWithSame')}
            </Button>
            <Button full variant="ghost" onClick={() => void shareResult()}>
              <Share2 className="size-4" /> {t('host.shareResult')}
            </Button>
            <Button
              full
              variant="ghost"
              onClick={() => {
                // Libère la salle (session + PIN) — best-effort, sans bloquer la sortie.
                closeSession(sessionId, pin).catch(() => undefined);
                reset();
                nav('/');
              }}
            >
              {t('host.newGame')}
            </Button>
          </div>
        </div>
      ) : null}

      {state !== 'LOBBY' && state !== 'PODIUM' ? (
        <div className="mt-4">
          <PlayersPanel pin={pin} players={players} onKick={kick} />
        </div>
      ) : null}
      {state !== 'LOBBY' ? (
        <div className="mt-auto pt-4">
          <ReactionBar onSend={e => void sendReaction(sessionId, e)} />
        </div>
      ) : null}
    </Screen>
  );
}
