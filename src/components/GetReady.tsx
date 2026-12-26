import type { PublicQuestion } from '@shared/contracts';
import { COUNTDOWN_MS } from '@shared/gameState';
import { useT } from '../i18n';
import { Countdown } from './Countdown';

/** « 3, 2, 1 » avant la question, le même chez l'hôte, les joueurs et à l'écran. */
export function GetReady({
  current,
  muted = false,
  large = false,
}: {
  current: PublicQuestion;
  muted?: boolean;
  large?: boolean;
}) {
  const t = useT();
  return (
    <div
      className={`flex flex-1 flex-col items-center justify-center gap-4 text-center ${large ? 'text-4xl' : 'text-xl'}`}
    >
      <p className="text-white/70">
        {t('common.questionN', { n: current.index + 1, total: current.total })}
      </p>
      <p role="status" className="font-display">
        {t('countdown.ready')}
      </p>
      <Countdown
        endsAt={current.activatedAt + COUNTDOWN_MS}
        muted={muted}
        className={`text-brand-soft ${large ? 'text-9xl' : 'text-8xl'}`}
      />
    </div>
  );
}
