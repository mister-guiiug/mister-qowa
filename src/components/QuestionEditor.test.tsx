import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionEditor } from './QuestionEditor';
import { blankQuestion, type DraftQuestion } from '../lib/quizDraft';
import { useLang } from '../i18n';
import { fr } from '../i18n/fr';

/**
 * L'AJOUT D'IMAGE N'EST PROPOSÉ QUE SI UN BUCKET EXISTE.
 *
 * Firebase réserve Storage à l'offre payante : sans bucket, le bouton ouvrait
 * le sélecteur, compressait la photo, puis échouait à chaque fois.
 */

// Le vrai module ouvrirait une application Firebase dans jsdom.
vi.mock('../lib/media', () => ({ uploadQuestionImage: vi.fn() }));

function monter(patch: Partial<DraftQuestion> = {}) {
  const onChange = vi.fn();
  render(
    <QuestionEditor
      q={{ ...blankQuestion(), ...patch }}
      index={0}
      count={1}
      onChange={onChange}
      onRemove={vi.fn()}
      onMove={vi.fn()}
    />
  );
  return onChange;
}

const reseau = (enLigne: boolean) =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(enLigne);

beforeEach(() => {
  act(() => useLang.setState({ lang: 'fr', dict: fr }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('sans espace de stockage', () => {
  beforeEach(() => vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', ''));

  it("ne propose pas d'ajouter une image", () => {
    monter();
    expect(screen.queryByLabelText('Ajouter une image')).toBeNull();
  });

  it("ne réclame pas de réseau : il n'y a plus rien à envoyer", () => {
    reseau(false);
    monter();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it("laisse décrire ou retirer l'image d'un quiz déjà illustré", () => {
    const onChange = monter({ mediaUrl: 'https://exemple.test/a.png' });
    expect(
      screen.getByLabelText('Description de l’image de la question 1')
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer l’image' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ mediaUrl: undefined, mediaAlt: undefined })
    );
  });
});

describe('avec un espace de stockage', () => {
  beforeEach(() =>
    vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', 'exemple.firebasestorage.app')
  );

  it("propose d'ajouter une image", () => {
    monter();
    expect(screen.getByLabelText('Ajouter une image')).toBeTruthy();
  });

  it('dit pourquoi le bouton est inactif hors ligne', () => {
    reseau(false);
    monter();
    expect(screen.getByRole('status').textContent).not.toBe('');
  });
});
