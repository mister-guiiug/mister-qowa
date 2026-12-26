import { describe, expect, it } from 'vitest';
import { publicQuestionFields } from '@shared/game';
import { TEAM_PRESETS } from '@shared/teams';
import { en } from '../i18n/en';
import type { Key } from '../i18n';
import { optionsIn, teamName } from './labels';

const t = (key: Key) => String(en[key]);

describe('libellés écrits par l’app', () => {
  it('« Vrai / Faux » se lit dans la langue du joueur', () => {
    const publique = publicQuestionFields(
      {
        id: 'q',
        type: 'true_false',
        prompt: '?',
        basePoints: 1000,
        timeLimitMs: 5000,
        correct: true,
      },
      0,
      1
    );
    expect(optionsIn(publique, t)).toMatchObject({
      options: [
        { id: 'true', label: 'True' },
        { id: 'false', label: 'False' },
      ],
    });
  });

  it('les réponses écrites par l’auteur ne sont pas touchées', () => {
    const qcm = {
      type: 'multiple_choice',
      options: [{ id: 'true', label: 'Vrai' }],
    };
    expect(optionsIn(qcm, t)).toBe(qcm);
  });

  it('chaque équipe a un nom traduit', () => {
    expect(TEAM_PRESETS.map(x => teamName(x.id, x.name, t))).toEqual([
      'Red',
      'Blue',
      'Yellow',
      'Green',
    ]);
    expect(teamName('autre', 'Les Lions', t)).toBe('Les Lions');
  });
});
