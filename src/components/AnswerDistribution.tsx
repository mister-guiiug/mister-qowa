import type { QuizOption } from '@shared/contracts';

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
  return (
    <div className="flex flex-col gap-2">
      {options.map(o => {
        const n = byChoice[o.id] ?? 0;
        const pct = total ? Math.round((100 * n) / total) : 0;
        const ok = o.id === correctId;
        return (
          <div
            key={o.id}
            className="flex flex-wrap items-center gap-x-2 gap-y-1"
          >
            <span
              className={`basis-full text-sm sm:w-28 sm:basis-auto sm:truncate ${ok ? 'font-semibold text-green-400' : 'text-white/70'}`}
            >
              {o.label}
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
