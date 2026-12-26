import { Check } from 'lucide-react';
import type { Question } from '@shared/contracts';
import { groupFreeAnswers } from '@shared/round';
import { useT } from '../i18n';
import { Button } from '../lib/ui';

/**
 * Ce que les joueurs ont tapé (vue host). Aucune règle ne prévoit tous les
 * synonymes : l'hôte accepte d'un clic une réponse comptée fausse à tort.
 */
export function FreeAnswers({
  question,
  answers,
  disabled,
  onAccept,
}: {
  question: Extract<Question, { type: 'free_text' }>;
  answers: string[];
  disabled: boolean;
  onAccept: (text: string) => void;
}) {
  const t = useT();
  return (
    <section className="flex flex-col gap-2">
      <p className="text-center font-semibold text-green-400">
        {t('play.expectedAnswer', {
          answer: question.acceptedAnswers[0] ?? '',
        })}
      </p>
      <ul
        aria-label={t('host.freeAnswers')}
        className="flex max-h-72 flex-col gap-2 overflow-auto"
      >
        {groupFreeAnswers(question, answers).map(g => (
          <li
            key={g.text}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-1 text-sm"
          >
            <span className="min-w-0 break-words">
              {g.text}{' '}
              <span className="text-white/60 tabular-nums">× {g.count}</span>
            </span>
            {g.correct ? (
              <Check
                role="img"
                aria-label={t('qe.correctAnswerAria')}
                className="size-5 shrink-0 text-green-400"
              />
            ) : (
              <Button
                compact
                variant="ghost"
                className="shrink-0"
                disabled={disabled}
                aria-label={t('host.acceptAria', { answer: g.text })}
                onClick={() => onAccept(g.text)}
              >
                {t('host.accept')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
