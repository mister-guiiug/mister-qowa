import { Check } from 'lucide-react';
import type { QuizOption } from '@shared/contracts';
import { useT } from '../i18n';
import { answerStyle } from './answerStyles';

/** Barres de répartition des réponses (vue host), bonne réponse en vert. */
export function AnswerDistribution({
  options,
  byChoice,
  total,
  correctId,
}: {
  options: QuizOption[];
  byChoice: Record<string, number>;
  total: number;
  correctId?: string;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      {options.map((o, i) => {
        const n = byChoice[o.id] ?? 0;
        const pct = total ? Math.round((100 * n) / total) : 0;
        const ok = o.id === correctId;
        const { bg, fg, Icon } = answerStyle(i);
        return (
          <div
            key={o.id}
            className="flex flex-wrap items-center gap-x-2 gap-y-1"
          >
            <span
              className={`flex basis-full items-center gap-2 text-sm sm:w-36 sm:basis-auto ${ok ? 'font-semibold text-green-400' : 'text-white/70'}`}
            >
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded ${bg} ${fg}`}
              >
                <Icon className="size-3" />
              </span>
              <span className="min-w-0 sm:truncate">{o.label}</span>
              {ok && (
                <Check
                  role="img"
                  aria-label={t('qe.correctAnswerAria')}
                  className="size-4 shrink-0"
                />
              )}
            </span>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-all ${ok ? 'bg-answer-green' : 'bg-brand'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-8 text-right text-sm tabular-nums text-white/60">
              {n}
            </span>
          </div>
        );
      })}
    </div>
  );
}
