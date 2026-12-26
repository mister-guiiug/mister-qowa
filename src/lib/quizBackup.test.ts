// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Quiz } from '@shared/contracts';
import {
  backupId,
  missingQuizzes,
  newBackupCode,
  openQuizzes,
  sealQuizzes,
} from './quizBackup';

const quiz = (id: string, title = 'Capitales'): Quiz => ({
  id,
  title,
  questions: [
    {
      id: 'q0',
      type: 'free_text',
      prompt: 'Capitale de l’Australie ?',
      timeLimitMs: 20_000,
      basePoints: 1000,
      acceptedAnswers: ['Canberra'],
      caseSensitive: false,
    },
  ],
});

describe('sauvegarde en ligne', () => {
  it('le code rend les quiz tels quels', async () => {
    const code = newBackupCode();
    const sealed = await sealQuizzes([quiz('a')], code);
    expect(await openQuizzes(sealed, code)).toEqual([quiz('a')]);
  });

  it('ce qui part en ligne ne montre ni les réponses ni le code', async () => {
    const code = newBackupCode();
    const sealed = await sealQuizzes([quiz('a')], code);
    expect(sealed + (await backupId(code))).not.toContain(code);
    expect(atob(sealed)).not.toContain('Canberra');
  });

  it('un autre code ne l’ouvre pas', async () => {
    const sealed = await sealQuizzes([quiz('a')], newBackupCode());
    await expect(openQuizzes(sealed, newBackupCode())).rejects.toMatchObject({
      key: 'err.backupUnreadable',
    });
  });

  it('un code mal recopié est refusé d’emblée', () => {
    expect(() => backupId('abc')).toThrow();
  });

  it('une bibliothèque trop lourde est refusée avant l’envoi', async () => {
    const lourde = Array.from({ length: 9000 }, (_, i) => quiz(`q${i}`));
    await expect(sealQuizzes(lourde, newBackupCode())).rejects.toMatchObject({
      key: 'err.backupTooBig',
    });
  });

  it('récupérer n’écrase rien et ne double rien', () => {
    const mine = [quiz('a'), quiz('b', 'Fleuves')];
    const missing = missingQuizzes(mine, [
      quiz('x'), // même contenu que « a »
      quiz('b', 'Fleuves, modifié ailleurs'),
      quiz('c', 'Nouveau'),
    ]);
    expect(missing.map(q => q.title)).toEqual([
      'Fleuves, modifié ailleurs',
      'Nouveau',
    ]);
    expect(missing[0]!.id).not.toBe('b');
    expect(missing[1]!.id).toBe('c');
  });
});
