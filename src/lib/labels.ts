/**
 * Libellés que l'app écrit elle-même dans une partie. Ils y sont stockés en
 * français : chacun les relit ici dans SA langue, d'après leur identifiant.
 */
import type { QuizOption } from '@shared/contracts';
import type { Key } from '../i18n';

type Translate = (key: Key) => string;

export function optionsIn<Q extends { type: string; options?: QuizOption[] }>(
  question: Q,
  t: Translate
): Q {
  if (question.type !== 'true_false' || !question.options) return question;
  return {
    ...question,
    options: question.options.map(o => ({
      ...o,
      label: t(o.id === 'true' ? 'qe.true' : 'qe.false'),
    })),
  };
}

const TEAM_KEYS: Record<string, Key> = {
  red: 'team.red',
  blue: 'team.blue',
  yellow: 'team.yellow',
  green: 'team.green',
};

export function teamName(id: string, stored: string, t: Translate): string {
  const key = TEAM_KEYS[id];
  return key ? t(key) : stored;
}
