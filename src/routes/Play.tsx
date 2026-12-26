import { useEffect, useState } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { Check, X, Share2 } from 'lucide-react';
import { Screen, Button, Spinner } from '../lib/ui';
import {
  shareOrCopy,
  currentAppUrl,
} from '@mister-guiiug/dev-pwa-config/share';
import { useWakeLock } from '@mister-guiiug/dev-pwa-config/react/use-wake-lock';
import { useAuthUid } from '../hooks/useAuthUid';
import {
  usePlayerView,
  useReactions,
  useTeamLeaderboard,
} from '../hooks/useGameSubscription';
import { useGameStore } from '../store/gameStore';
import { useProfile } from '../store/profileStore';
import { submitAnswer, sendReaction, keepPlayerPresent } from '../firebase/api';
import { FloatingReactions, ReactionBar } from '../components/Reactions';
import { TeamLeaderboard } from '../components/TeamLeaderboard';
import { AnswerGrid } from '../components/AnswerGrid';
import { GetReady } from '../components/GetReady';
import { Countdown } from '../components/Countdown';
import { TimerBar } from '../components/TimerBar';
import { Leaderboard } from '../components/Leaderboard';
import { Podium } from '../components/Podium';
import {
  useServerOffset,
  useRtdbPresence,
  serverNow,
} from '../hooks/useServerTime';
import { feedback } from '../lib/feedback';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { useErr, useT } from '../i18n';

export function Play() {
  const t = useT();
  const err = useErr();
  const offset = useServerOffset();
  // Publie `.info/connected` pour le bandeau du shell (cet écran a déjà payé le SDK).
  useRtdbPresence();
  // Répondre écrit dans RTDB. Hors ligne la promesse ne se règle jamais : l'écran
  // afficherait « Réponse envoyée » pour une réponse qui n'est jamais partie.
  // C'est le mensonge que ce garde supprime.
  const guard = useNetworkGuard();
  const { sessionId } = useParams();
  const nav = useNavigate();
  const uid = useAuthUid();
  const pseudo = useGameStore(s => s.pseudo);
  // Fiche à réinscrire après une coupure — celle de CETTE salle uniquement.
  const player = useGameStore(s =>
    s.role === 'player' && s.sessionId === sessionId ? s.player : null
  );
  const reset = useGameStore(s => s.reset);
  const recordGame = useProfile(s => s.recordGame);
  const [inscription, setInscription] = useState(0);
  const {
    state,
    current,
    reveal,
    correctChoice,
    explanation,
    kicked,
    paused,
    hostAway,
    leaderboard,
    score,
  } = usePlayerView(sessionId ?? null, uid, inscription);
  const reactions = useReactions(sessionId ?? null, inscription);
  const teamStandings = useTeamLeaderboard(sessionId ?? null, inscription);
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** Question posée sous ses yeux : un retardataire n'a pas « oublié » de répondre. */
  const [askedKey, setAskedKey] = useState<string | null>(null);
  const [waitedTooLong, setWaitedTooLong] = useState(false);

  // Reset à chaque nouvelle question OU re-pose de la même (activatedAt change).
  // Ajusté pendant le rendu plutôt que dans un effet : c'est le motif recommandé
  // pour réinitialiser un état quand une entrée change, sans rendu en cascade.
  const questionKey = `${current?.questionId ?? ''}#${current?.activatedAt ?? ''}`;
  const [lastQuestionKey, setLastQuestionKey] = useState(questionKey);
  if (questionKey !== lastQuestionKey) {
    setLastQuestionKey(questionKey);
    setPicked(null);
    setText('');
  }

  if (state === 'QUESTION_ACTIVE' && current && askedKey !== questionKey)
    setAskedKey(questionKey);

  // Idem pour le compte à rebours « session injoignable » : l'état ne porte que
  // le dépassement du délai, la condition d'affichage est dérivée.
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    setWaitedTooLong(false);
  }
  // Une salle qu'on a vue vivre et qui disparaît a été fermée : inutile d'attendre.
  const [seen, setSeen] = useState(false);
  if (state && !seen) setSeen(true);
  const notFound = !state && (seen || waitedTooLong);

  // Session injoignable après un délai : sortie de secours plutôt qu'un spinner figé.
  useEffect(() => {
    if (state) return;
    const id = setTimeout(() => setWaitedTooLong(true), 8000);
    return () => clearTimeout(id);
  }, [state]);

  useEffect(() => {
    if (!sessionId || !uid || !player || kicked) return;
    return keepPlayerPresent(sessionId, uid, player, () =>
      setInscription(n => n + 1)
    );
  }, [sessionId, uid, player, kicked]);

  // Un téléphone qui se verrouille entre deux questions quitte la partie.
  useWakeLock(!!state && state !== 'PODIUM' && !kicked);

  // Son/vibration au résultat de la question.
  useEffect(() => {
    if (state !== 'LEADERBOARD' || !reveal) return;
    if (reveal.correct) feedback.correct();
    else feedback.wrong();
  }, [state, reveal]);

  // Fanfare au podium.
  useEffect(() => {
    if (state === 'PODIUM') feedback.finish();
  }, [state]);

  // Ambiance sonore pendant la question (coupée en pause, à la clôture, au kick).
  useEffect(() => {
    if (state !== 'QUESTION_ACTIVE' || !current || paused || kicked) {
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
    kicked,
    current?.questionId,
    current?.activatedAt,
    current?.timeLimitMs,
    offset,
  ]);

  // Comptabilise la partie dans le profil local (idempotent par sessionId :
  // recordGame ignore un 2e appel pour la même session).
  useEffect(() => {
    if (state !== 'PODIUM' || !sessionId || !uid) return;
    const rank = leaderboard.findIndex(e => e.uid === uid);
    if (rank >= 0) {
      recordGame({ sessionId, rank: rank + 1, points: score?.total ?? 0 });
    }
  }, [state, sessionId, uid, leaderboard, score, recordGame]);

  const eliminated = score?.eliminated === true;

  async function pick(choice: string) {
    if (!sessionId || !current || picked || paused || eliminated) return;
    if (!guard.allowed) return;
    setPicked(choice);
    setError(null);
    try {
      await submitAnswer(sessionId, current.questionId, choice);
    } catch (e) {
      setError(err(e));
      setPicked(null);
    }
  }

  if (!sessionId) return <Navigate to="/" replace />;
  if (kicked)
    return (
      <Screen className="justify-center">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="font-display text-2xl">{t('play.kicked')}</p>
          <p className="text-white/60">{t('play.kickedMsg')}</p>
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
      </Screen>
    );
  if (!uid || !state)
    return (
      <Screen className="justify-center">
        {notFound ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="font-display text-2xl">
              {t(seen ? 'play.closed' : 'common.notFound')}
            </p>
            <p className="text-white/60">
              {t(seen ? 'play.closedMsg' : 'common.sessionGone')}
            </p>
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
          <Spinner label={t('common.connecting')} />
        )}
      </Screen>
    );

  const myRank = leaderboard.findIndex(e => e.uid === uid);
  const eliminatedCard = eliminated ? (
    <div
      role="status"
      className="rounded-3xl bg-white/10 p-4 text-center sm:p-6"
    >
      <p className="font-display text-2xl">{t('play.eliminated')}</p>
      <p className="text-white/60">{t('play.eliminatedMsg')}</p>
    </div>
  ) : null;
  const ord = (r: number) => t('common.ordinal', { n: r + 1 });

  return (
    <Screen>
      <FloatingReactions items={reactions} />
      {hostAway && state !== 'PODIUM' ? (
        <p
          role="status"
          className="mb-4 rounded-xl bg-amber-500/20 px-4 py-2 text-center text-sm text-amber-100"
        >
          {t('play.hostAway')}
        </p>
      ) : null}
      {state === 'LOBBY' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="font-display text-2xl">
            {t('play.welcome', { pseudo: pseudo ?? '' })}
          </p>
          <p className="text-white/60">{t('play.waiting')}</p>
        </div>
      ) : null}

      {state === 'QUESTION_COUNTDOWN' && current ? (
        <GetReady current={current} />
      ) : null}

      {state === 'QUESTION_ACTIVE' && current ? (
        <div className="flex flex-1 flex-col gap-4 sm:gap-6">
          <div className="flex items-center justify-between text-white/60">
            <span className="flex items-center gap-2">
              {t('common.questionN', {
                n: current.index + 1,
                total: current.total,
              })}
              {score && score.streak >= 2 ? (
                <span aria-hidden className="font-semibold text-amber-300">
                  🔥 {score.streak}
                </span>
              ) : null}
            </span>
            {paused ? (
              <span className="rounded-xl bg-amber-500/20 px-3 py-1 font-display text-amber-200">
                {t('play.pauseBadge')}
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
          <h2 className="font-display text-xl text-pretty">{current.prompt}</h2>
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
          {eliminatedCard}
          {current.options ? (
            <AnswerGrid
              options={current.options}
              onPick={guard.wrap(pick)}
              disabled={
                picked !== null || paused || eliminated || !guard.allowed
              }
              picked={picked}
            />
          ) : (
            <form
              onSubmit={e => {
                e.preventDefault();
                if (text.trim()) pick(text.trim());
              }}
              className="flex flex-col gap-3"
            >
              <input
                value={text}
                onChange={e => setText(e.target.value)}
                disabled={picked !== null || paused || eliminated}
                maxLength={200}
                placeholder={t('play.answerPlaceholder')}
                className="rounded-2xl bg-white/10 px-4 py-3 text-lg outline-none ring-1 ring-white/15 focus:ring-brand"
              />
              <Button
                type="submit"
                full
                disabled={
                  picked !== null || paused || eliminated || !text.trim()
                }
                {...guard.disabledProps}
              >
                {t('play.send')}
              </Button>
            </form>
          )}
          {guard.reason ? (
            <p
              role="status"
              className="rounded-xl bg-amber-500/20 px-4 py-2 text-center text-sm text-amber-100"
            >
              {guard.reason}
            </p>
          ) : null}
          {picked ? (
            <p className="text-center text-white/60">{t('play.sent')}</p>
          ) : null}
          {error ? (
            <p className="text-center text-sm text-rose-300">{error}</p>
          ) : null}
        </div>
      ) : null}

      {state === 'LEADERBOARD' ? (
        <div className="flex flex-1 flex-col gap-4 sm:gap-6">
          {/* Sans réponse à corriger, un éliminé n'a ni voté ni « oublié » de
              répondre : seule sa fiche de spectateur est vraie. */}
          {eliminated && !reveal ? null : current && !current.scored ? (
            <div
              role="status"
              className="rounded-3xl bg-white/10 p-4 text-center sm:p-6"
            >
              <p className="font-display text-2xl">{t('play.voteThanks')}</p>
            </div>
          ) : reveal ? (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-3xl p-4 text-center sm:p-6 ${
                reveal.correct ? 'bg-answer-green/30' : 'bg-answer-red/30'
              }`}
            >
              {reveal.correct ? (
                <Check className="mx-auto size-10" />
              ) : (
                <X className="mx-auto size-10" />
              )}
              <p className="mt-2 font-display text-2xl">
                {reveal.correct ? t('play.correct') : t('play.wrong')}
              </p>
              <p className="text-white/80">
                {t('play.awarded', { n: reveal.awarded })}
                {reveal.correct && score && score.streak >= 2 ? (
                  <span aria-hidden> · 🔥 {score.streak}</span>
                ) : null}
              </p>
            </div>
          ) : picked === null && askedKey === questionKey ? (
            <div
              role="status"
              className="rounded-3xl bg-answer-red/20 p-4 text-center sm:p-6"
            >
              <p className="font-display text-2xl">{t('play.noAnswer')}</p>
              <p className="text-white/70">{t('play.zeroPt')}</p>
            </div>
          ) : (
            <p className="text-center text-white/60">{t('play.results')}</p>
          )}
          {eliminatedCard}
          {current?.type === 'free_text' && correctChoice ? (
            <p className="text-center text-white/80">
              {t('play.expectedAnswer', { answer: correctChoice })}
            </p>
          ) : null}
          {current?.options && correctChoice ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {current.options.map(o => {
                const ok = o.id === correctChoice;
                const myWrong = o.id === picked && !ok;
                return (
                  <div
                    key={o.id}
                    className={`flex items-center gap-2 rounded-xl p-3 text-sm font-semibold ${
                      ok
                        ? 'bg-answer-green/40'
                        : myWrong
                          ? 'bg-answer-red/40'
                          : 'bg-white/5 text-white/50'
                    }`}
                  >
                    {ok ? (
                      <Check className="size-4 shrink-0" />
                    ) : myWrong ? (
                      <X className="size-4 shrink-0" />
                    ) : null}
                    <span>{o.label}</span>
                  </div>
                );
              })}
            </div>
          ) : null}
          {explanation ? (
            <p className="rounded-2xl bg-white/5 px-4 py-3 text-sm text-white/80">
              💡 {explanation}
            </p>
          ) : null}
          {teamStandings.length ? (
            <TeamLeaderboard standings={teamStandings} />
          ) : null}
          <Leaderboard entries={leaderboard} highlightUid={uid} max={5} />
          {myRank >= 0 ? (
            <p className="text-center text-white/60">
              {t('play.rankLine', {
                rank: ord(myRank),
                // Du classement, comme le rang : `score` arrive à part.
                pts: leaderboard[myRank]!.total,
              })}
            </p>
          ) : null}
        </div>
      ) : null}

      {state === 'PODIUM' ? (
        <div className="flex flex-1 flex-col justify-center gap-8">
          {teamStandings.length ? (
            <TeamLeaderboard standings={teamStandings} />
          ) : null}
          <Podium entries={leaderboard} />
          {myRank >= 0 ? (
            <p className="text-center font-display text-xl">
              {t('play.podiumRank', { rank: ord(myRank) })}
            </p>
          ) : null}
          {myRank >= 0 ? (
            <Button
              full
              variant="ghost"
              onClick={() =>
                void shareOrCopy({
                  title: 'Mister Qowa',
                  text: t('play.shareScoreText', {
                    rank: ord(myRank),
                    pts: score?.total ?? 0,
                  }),
                  url: currentAppUrl(),
                })
              }
            >
              <Share2 className="size-4" /> {t('play.shareScore')}
            </Button>
          ) : null}
          <Button
            full
            variant="ghost"
            onClick={() => {
              reset();
              nav('/');
            }}
          >
            {t('play.quit')}
          </Button>
        </div>
      ) : null}

      {state !== 'LOBBY' ? (
        <div className="mt-auto pt-4">
          <ReactionBar
            onSend={guard.wrap((e: string) => void sendReaction(sessionId, e))}
          />
        </div>
      ) : null}
    </Screen>
  );
}
