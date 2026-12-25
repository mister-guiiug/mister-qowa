import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateQuiz } from './ai';
import {
  DEFAULT_MODELS,
  KNOWN_MODELS,
  type AiProvider,
} from '../store/settingsStore';

/**
 * LE CORPS ENVOYÉ AUX FOURNISSEURS. Un paramètre que le modèle choisi ne connaît
 * pas ou plus rend un 400, et l'écran n'en montre qu'un code d'erreur : la liste
 * de modèles ne vaut que si la requête convient à chacun d'eux.
 */
const QUIZ = {
  title: 'Volcans',
  questions: [
    { type: 'true_false', prompt: 'L’Etna est actif.', answer: true },
  ],
};
const PARAMS = { topic: 'Volcans', count: 3, difficulty: 'moyen' as const };

function repondre(corps: unknown) {
  const appel = vi.fn<typeof fetch>(async () => Response.json(corps));
  vi.stubGlobal('fetch', appel);
  return () => {
    const [url, init] = appel.mock.calls[0]!;
    return { url: String(url), body: JSON.parse(String(init?.body)) };
  };
}
const outil = (stop_reason: string) => ({
  stop_reason,
  content: [
    { type: 'thinking', thinking: '' },
    { type: 'tool_use', input: QUIZ },
  ],
});
const cfg = (provider: AiProvider, model = '') => ({
  provider,
  apiKey: 'cle-de-test',
  models: { [provider]: model },
});

afterEach(() => vi.unstubAllGlobals());

describe('modèles proposés', () => {
  it.each(['gemini', 'anthropic'] as const)(
    'le défaut %s est dans la liste',
    p => expect(KNOWN_MODELS[p]).toContain(DEFAULT_MODELS[p])
  );
});

describe('requête Anthropic', () => {
  it.each(KNOWN_MODELS.anthropic)('%s : aucun outil imposé', async model => {
    const envoi = repondre(outil('tool_use'));
    const quiz = await generateQuiz(PARAMS, cfg('anthropic', model));
    expect(quiz.title).toBe('Volcans');
    expect(envoi().body).toMatchObject({
      model,
      tool_choice: { type: 'auto' },
      output_config: { effort: 'low' },
    });
  });

  it('modèle saisi à la main : envoyé tel quel, sans réglage d’effort', async () => {
    const envoi = repondre(outil('tool_use'));
    await generateQuiz(PARAMS, cfg('anthropic', ' claude-haiku-4-5 '));
    expect(envoi().body.model).toBe('claude-haiku-4-5');
    expect(envoi().body).not.toHaveProperty('output_config');
  });

  it('accepte le JSON rendu en texte, sans appel d’outil', async () => {
    repondre({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(QUIZ) }],
    });
    const quiz = await generateQuiz(PARAMS, cfg('anthropic'));
    expect(quiz.questions).toHaveLength(1);
  });

  it('écarte une réponse coupée, même si elle se lit', async () => {
    repondre(outil('max_tokens'));
    await expect(generateQuiz(PARAMS, cfg('anthropic'))).rejects.toMatchObject({
      key: 'err.aiBadFormat',
    });
  });
});

describe('requête Gemini', () => {
  const reponse = {
    candidates: [{ content: { parts: [{ text: JSON.stringify(QUIZ) }] } }],
  };

  it('vide : modèle par défaut, réflexion basse, pas de température', async () => {
    const envoi = repondre(reponse);
    await generateQuiz(PARAMS, cfg('gemini'));
    expect(envoi().url).toContain(`/models/${DEFAULT_MODELS.gemini}:`);
    const { generationConfig } = envoi().body;
    expect(generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
    expect(generationConfig).not.toHaveProperty('temperature');
  });

  it('modèle saisi à la main : aucun réglage de réflexion', async () => {
    const envoi = repondre(reponse);
    await generateQuiz(PARAMS, cfg('gemini', 'gemini-2.5-flash-lite'));
    expect(envoi().url).toContain('/models/gemini-2.5-flash-lite:');
    expect(envoi().body.generationConfig).not.toHaveProperty('thinkingConfig');
  });
});
