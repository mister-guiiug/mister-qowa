import type { QuizOption } from '@shared/contracts';
import { answerStyle } from './answerStyles';

export function AnswerGrid({
  options,
  onPick,
  disabled = false,
  picked = null,
}: {
  options: QuizOption[];
  onPick: (id: string) => void;
  disabled?: boolean;
  picked?: string | null;
}) {
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
      {options.map((o, i) => {
        const s = answerStyle(i);
        const dim = picked !== null && picked !== o.id;
        return (
          <button
            key={o.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(o.id)}
            aria-pressed={picked === o.id}
            className={`flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 sm:min-h-20 text-left text-lg font-bold shadow-lg transition active:scale-[.98] disabled:cursor-not-allowed ${s.bg} ${s.fg} ${
              dim ? 'opacity-40' : 'opacity-100'
            }`}
          >
            <s.Icon className="size-6 shrink-0" />
            <span className="min-w-0 hyphens-auto break-words">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
