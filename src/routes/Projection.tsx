import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Check, Maximize, Pause } from 'lucide-react';
import { currentAppUrl } from '@mister-guiiug/dev-pwa-config/share';
import { useWakeLock } from '@mister-guiiug/dev-pwa-config/react/use-wake-lock';
import type { QuizOption } from '@shared/contracts';
import { Spinner } from '../lib/ui';
import {
  useAnswerStats,
  useHostView,
  usePublishedAnswer,
  useReactions,
  useSessionMeta,
  useTeamLeaderboard,
} from '../hooks/useGameSubscription';
import { useAuthUid } from '../hooks/useAuthUid';
import { useRtdbPresence, useServerOffset } from '../hooks/useServerTime';
import { answerStyle } from '../components/answerStyles';
import { GetReady } from '../components/GetReady';
import { Countdown } from '../components/Countdown';
import { JoinQr } from '../components/JoinQr';
import { Leaderboard } from '../components/Leaderboard';
import { Podium } from '../components/Podium';
import { FloatingReactions } from '../components/Reactions';
import { TeamLeaderboard } from '../components/TeamLeaderboard';
import { TimerBar } from '../components/TimerBar';
import { useT } from '../i18n';

/** Bien plus que les deux rangées de pseudos visibles au salon. */
const MAX_NAMES = 24;

/** « 1234 5678 » : se lit et se recopie de loin. */
const spaced = (pin: string) => pin.replace(/(\d{4})(?=\d)/, '$1 ');

/** Un énoncé long rétrécit plutôt que de pousser les réponses hors champ. */
const promptSize = (prompt: string) =>
  prompt.length > 180
    ? 'text-3xl'
    : prompt.length > 90
      ? 'text-4xl'
      : 'text-5xl';

/**
 * ÉCRAN PROJETÉ : la partie en grand, pour une télé ou un vidéoprojecteur.
 *
 * Lecture seule : il ne fait jamais avancer la partie. L'hôte l'ouvre depuis
 * son propre navigateur, dont il partage le compte ; c'est ce qui lui donne
 * accès aux joueurs et aux scores sans rien changer aux Security Rules.
 *
 * Tout est dimensionné en `rem`, et `index.css` fait suivre la taille de l'écran
 * au `rem` tant que `data-projection` est présent.
 */
export function Projection() {
  const t = useT();
  const { sessionId = null } = useParams();
  const uid = useAuthUid();
  const { pin, hostUid } = useSessionMeta(sessionId);
  // Ailleurs que chez l'hôte, les Rules refuseraient : on ne demande rien.
  const sid = uid && hostUid === uid ? sessionId : null;
  const {
    state,
    current,
    players,
    playerCount,
    scores,
    paused,
    eliminationMode,
    leaderboard,
  } = useHostView(sid);
  const stats = useAnswerStats(sid, current?.questionId ?? null);
  const teams = useTeamLeaderboard(sid);
  const reactions = useReactions(sid);
  const published = usePublishedAnswer(sid, current?.questionId ?? null);
  const offset = useServerOffset();
  useRtdbPresence();
  useWakeLock(!!state && state !== 'PODIUM');

  // Partie fermée : on le sait tout de suite si on l'a vue vivre, sinon on
  // laisse à la connexion le temps de se faire.
  const [seen, setSeen] = useState(false);
  if (state && !seen) setSeen(true);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), 8000);
    return () => clearTimeout(id);
  }, []);

  if (!state || !sid)
    return (
      <Frame center>
        {uid && hostUid && hostUid !== uid ? (
          <p className="max-w-3xl text-center text-2xl">
            {t('screen.notHost')}
          </p>
        ) : seen || waited ? (
          <p className="text-center text-2xl">{t('common.sessionGone')}</p>
        ) : (
          <Spinner label={t('host.connecting')} />
        )}
      </Frame>
    );

  // Les derniers arrivés d'abord : chacun se voit entrer, même à cent joueurs.
  const names = Object.entries(players)
    .sort(([, a], [, b]) => b.joinedAt - a.joinedAt)
    .slice(0, MAX_NAMES);
  const appUrl = currentAppUrl();
  const survivors = Math.max(
    0,
    playerCount - Object.values(scores).filter(s => s.eliminated).length
  );

  if (state === 'LOBBY')
    return (
      <Frame>
        <div className="flex flex-1 items-center justify-center gap-16">
          <div className="min-w-0">
            <p className="text-2xl text-white/70">{t('screen.joinAt')}</p>
            <p className="mt-1 text-2xl font-semibold break-all">
              {appUrl.replace(/^https?:\/\/|\/$/g, '')}
            </p>
            <p className="mt-10 text-xl text-white/70">{t('pin.label')}</p>
            {pin ? (
              <p className="font-display text-8xl whitespace-nowrap tabular-nums text-brand-soft">
                {spaced(pin)}
              </p>
            ) : null}
          </div>
          {pin ? (
            <div className="shrink-0 rounded-3xl bg-white p-5 [&>*]:size-72">
              <JoinQr url={`${appUrl}#/join?pin=${pin}`} />
            </div>
          ) : null}
        </div>
        <p className="text-center text-2xl text-white/70">
          {t('host.playersConnected', { n: playerCount })}
        </p>
        <ul className="mx-auto flex h-24 max-w-[68%] flex-wrap content-start justify-center gap-3 overflow-hidden">
          {names.map(([puid, p]) => (
            <li
              key={puid}
              className="flex max-w-60 items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-lg"
            >
              {p.avatar ? <span aria-hidden>{p.avatar}</span> : null}
              <span className="truncate">{p.pseudo}</span>
            </li>
          ))}
        </ul>
      </Frame>
    );

  if (state === 'PODIUM')
    return (
      <Frame center>
        <FloatingReactions items={reactions} />
        <h1 className="text-center font-display text-5xl">
          {t('host.podiumTitle')}
        </h1>
        <div className="flex w-full items-center justify-center gap-16">
          {teams.length ? (
            <div className="min-w-0 flex-1 text-xl">
              <TeamLeaderboard standings={teams.slice(0, 6)} />
            </div>
          ) : null}
          <div className="w-full max-w-3xl min-w-0 flex-1">
            <Podium entries={leaderboard} large />
          </div>
        </div>
      </Frame>
    );

  if (!current) return <Frame center>{null}</Frame>;

  if (state === 'QUESTION_COUNTDOWN')
    return (
      <Frame>
        <GetReady current={current} muted large />
      </Frame>
    );

  const header = (right: ReactNode) => (
    <div className="flex min-h-18 items-center justify-between text-2xl text-white/70">
      <span>
        {t('common.questionN', { n: current.index + 1, total: current.total })}
      </span>
      {right}
    </div>
  );
  // Un code discret : les retardataires entrent en cours de partie.
  const footer = pin ? (
    <p className="text-lg text-white/70">
      {t('pin.label')}{' '}
      <span className="font-display tabular-nums">{spaced(pin)}</span>
    </p>
  ) : null;

  if (state === 'LEADERBOARD')
    return (
      <Frame>
        <FloatingReactions items={reactions} />
        {header(
          eliminationMode ? t('host.survivorsLine', { n: survivors }) : null
        )}
        <div className="grid flex-1 grid-cols-2 content-center items-start gap-16">
          <div className="flex min-w-0 flex-col gap-6">
            <h2 className="line-clamp-3 text-3xl text-pretty">
              {current.prompt}
            </h2>
            {current.options ? (
              <Answers
                options={current.options}
                byChoice={stats.byChoice}
                correct={published.correct}
              />
            ) : published.correct ? (
              <p className="text-2xl font-semibold text-green-400">
                {t('play.expectedAnswer', { answer: published.correct })}
              </p>
            ) : null}
            {published.explanation ? (
              <p className="text-xl text-white/80">{published.explanation}</p>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-col gap-4 text-xl">
            <h1 className="text-4xl">{t('host.leaderboardTitle')}</h1>
            {teams.length ? (
              <TeamLeaderboard standings={teams.slice(0, 6)} />
            ) : (
              <Leaderboard entries={leaderboard} max={6} />
            )}
          </div>
        </div>
        {footer}
      </Frame>
    );

  const endsAt = current.activatedAt + current.timeLimitMs;
  return (
    <Frame>
      <FloatingReactions items={reactions} />
      {header(
        paused ? (
          <span className="inline-flex items-center gap-3 rounded-2xl bg-amber-500/20 px-5 py-2 font-display text-3xl text-amber-200">
            <Pause className="size-8" /> {t('host.pause')}
          </span>
        ) : (
          <Countdown endsAt={endsAt} muted className="text-7xl text-white" />
        )
      )}
      {paused ? null : (
        <TimerBar
          endsAt={endsAt}
          timeLimitMs={current.timeLimitMs}
          offset={offset}
        />
      )}
      <div className="flex flex-1 items-center justify-center gap-12">
        <h1
          className={`max-w-[34em] min-w-0 text-center text-balance ${promptSize(current.prompt)}`}
        >
          {current.prompt}
        </h1>
        {current.mediaUrl ? (
          <img
            src={current.mediaUrl}
            alt={current.mediaAlt ?? ''}
            decoding="async"
            className="max-h-[40vh] max-w-[45%] rounded-2xl object-contain"
          />
        ) : null}
      </div>
      {current.options ? <Answers options={current.options} /> : null}
      <div className="grid min-h-10 grid-cols-3 items-center">
        {footer}
        <p className="col-start-2 text-center text-2xl">
          {t('host.answered', {
            count: stats.uids.filter(id => players[id]).length,
            total: playerCount,
          })}
          {eliminationMode ? t('host.inPlaySuffix', { n: survivors }) : ''}
        </p>
      </div>
    </Frame>
  );
}

/** Tuiles des joueurs ; `byChoice` ajoute les votes, `correct` la correction. */
function Answers({
  options,
  byChoice,
  correct,
}: {
  options: QuizOption[];
  byChoice?: Record<string, number>;
  correct?: string;
}) {
  const t = useT();
  const long = options.some(o => o.label.length > 50);
  return (
    <ul className={`grid gap-4 ${byChoice ? 'grid-cols-1' : 'grid-cols-2'}`}>
      {options.map((o, i) => {
        const { bg, fg, Icon } = answerStyle(i);
        const ok = o.id === correct;
        // Une mauvaise réponse perd son aplat, pas sa couleur ni sa forme.
        const wrong = !!correct && !ok;
        return (
          <li
            key={o.id}
            className={`flex min-w-0 items-center gap-4 rounded-2xl px-6 font-bold ${
              byChoice
                ? `py-3 ${long ? 'text-xl' : 'text-2xl'}`
                : `py-5 ${long ? 'text-2xl' : 'text-3xl'}`
            } ${wrong ? 'bg-white/10' : `${bg} ${fg}`}`}
          >
            <Icon
              className={`size-9 shrink-0 ${wrong ? `rounded-lg p-1.5 ${bg} ${fg}` : ''}`}
            />
            <span className="min-w-0 flex-1">{o.label}</span>
            {ok ? (
              <Check
                role="img"
                aria-label={t('qe.correctAnswerAria')}
                className="size-9 shrink-0"
              />
            ) : null}
            {byChoice ? (
              <span className="shrink-0 font-display tabular-nums">
                {byChoice[o.id] ?? 0}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Frame({
  children,
  center = false,
}: {
  children: ReactNode;
  center?: boolean;
}) {
  // Personne ne fait défiler une télé : ce qui ne tient pas se réduit, jusqu'à
  // la moitié, au lieu de sortir de l'écran. Avant l'affichage, donc sans saut.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const fit = () => {
      for (let scale = 100; scale >= 50; scale -= 5) {
        root.style.setProperty('--projection-fit', String(scale / 100));
        if (root.scrollHeight <= root.clientHeight) break;
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  return (
    <main
      data-projection
      className={`flex min-h-dvh w-full flex-col gap-6 px-12 py-8 ${
        center ? 'items-center justify-center' : ''
      }`}
    >
      {children}
      <FullscreenButton />
    </main>
  );
}

/** Le navigateur n'accorde le plein écran que sur un geste, dans cette fenêtre. */
function FullscreenButton() {
  const t = useT();
  const [active, setActive] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setActive(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (active || !document.fullscreenEnabled) return null;
  return (
    <button
      type="button"
      onClick={() =>
        void document.documentElement.requestFullscreen().catch(() => undefined)
      }
      className="fixed right-6 bottom-6 z-40 inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-lg hover:bg-white/20"
    >
      <Maximize className="size-5" /> {t('screen.fullscreen')}
    </button>
  );
}
