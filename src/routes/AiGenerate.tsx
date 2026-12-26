import { useState } from 'react';
import { GESTES, trackEvent } from '@mister-guiiug/dev-pwa-config/analytics';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  KeyRound,
  ExternalLink,
  RefreshCw,
  Pencil,
  Check,
} from 'lucide-react';
import { Screen, BackButton, Button, Card, Spinner } from '../lib/ui';
import {
  useAiSettings,
  effectiveModel,
  DEFAULT_MODELS,
  KNOWN_MODELS,
  KEY_HELP,
  type AiProvider,
} from '../store/settingsStore';
import {
  generateQuiz,
  generateOneQuestion,
  demoDraft,
  type Difficulty,
  type GenParams,
} from '../lib/ai';
import type { DraftQuestion, DraftQuiz } from '../lib/quizDraft';
import { saveDraft } from '../lib/draft';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { LANGS, useErr, useLang, useT, type Key, type Lang } from '../i18n';

const field =
  'min-w-0 rounded-2xl bg-white/10 px-4 py-3 text-base outline-none ring-1 ring-white/15 focus:ring-brand';

const PROVIDERS: { id: AiProvider; label: string }[] = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'anthropic', label: 'Anthropic Claude' },
];
const DIFFICULTIES: Difficulty[] = ['facile', 'moyen', 'difficile'];
const DIFF_KEY: Record<Difficulty, Key> = {
  facile: 'ai.diffFacile',
  moyen: 'ai.diffMoyen',
  difficile: 'ai.diffDifficile',
};
/** Valeur de liste « autre modèle » : jamais enregistrée ni envoyée. */
const MANUAL = '__manual__';
/** Langue du quiz : le nom envoyé à l'IA, dont l'invite est en français. */
const LANGUAGES: Record<Lang, string> = {
  fr: 'français',
  en: 'anglais',
  es: 'espagnol',
  de: 'allemand',
  it: 'italien',
};

function correctLabel(q: DraftQuestion, t: (key: Key) => string): string {
  if (q.type === 'true_false') return t(q.correct ? 'qe.true' : 'qe.false');
  if (q.type === 'multiple_choice')
    return q.options.find(o => o.id === q.correctOptionId)?.label ?? '—';
  return '—';
}

export function AiGenerate() {
  const t = useT();
  const lang = useLang(s => s.lang);
  const languageNames = new Intl.DisplayNames([lang], { type: 'language' });
  const err = useErr();
  const nav = useNavigate();
  const provider = useAiSettings(s => s.provider);
  const keys = useAiSettings(s => s.keys);
  const models = useAiSettings(s => s.models);
  const setProvider = useAiSettings(s => s.setProvider);
  const setKey = useAiSettings(s => s.setKey);
  const setModel = useAiSettings(s => s.setModel);

  // Saisie manuelle ouverte à la demande. Au chargement, un nom enregistré absent
  // de la liste l'ouvre de lui-même : il ne doit ni disparaître ni être remplacé.
  const [manual, setManual] = useState<Partial<Record<AiProvider, boolean>>>(
    {}
  );
  const savedModel = models[provider]?.trim() ?? '';
  const manualModel =
    manual[provider] ??
    (savedModel !== '' && !KNOWN_MODELS[provider].includes(savedModel));

  function pickModel(value: string) {
    setManual(m => ({ ...m, [provider]: value === MANUAL }));
    // En manuel on garde le nom courant, prêt à être retouché ; le défaut
    // s'enregistre vide, pour suivre le défaut de l'app s'il change.
    if (value !== MANUAL)
      setModel(provider, value === DEFAULT_MODELS[provider] ? '' : value);
  }

  const [topic, setTopic] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<Difficulty>('moyen');
  const [language, setLanguage] = useState(LANGUAGES[lang]);
  const [busy, setBusy] = useState(false);
  const [regenIndex, setRegenIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DraftQuiz | null>(null);
  // Générer appelle un fournisseur d'IA par HTTP : impossible hors ligne. Le quiz
  // de démonstration, lui, est en dur dans le bundle — il reste disponible.
  const guard = useNetworkGuard();

  const apiKey = keys[provider] ?? '';
  const params: GenParams = { topic, count, difficulty, language, sourceText };
  const cfg = { provider, apiKey, models };

  async function generate() {
    setError(null);
    if (!topic.trim() && !sourceText.trim()) {
      setError(t('ai.errNoTopic'));
      return;
    }
    if (!apiKey.trim()) {
      setError(t('ai.errNoKey'));
      return;
    }
    setBusy(true);
    /*
     * LA GÉNÉRATION IA EST LE SEUL GESTE DE CETTE APP QUI COÛTE DE L'ARGENT —
     * la clé est celle de l'utilisateur, mais l'appel part quand même, et son
     * taux d'échec est une information qu'on n'avait pas.
     *
     * TROIS ÉTAPES, parce que `lancee` sans `reussie` est précisément ce qu'il
     * faut voir : un modèle qui refuse, un quota dépassé, une clé invalide
     * produisent tous une génération lancée et jamais aboutie.
     *
     * NI LE SUJET, NI LE TEXTE SOURCE, NI LA CLÉ. Le sujet est saisi — il peut
     * porter un nom de classe, un prénom, un contenu de cours. La clé est un
     * secret. Aucun des trois ne part.
     */
    trackEvent(GESTES.OPERATION, { nom: 'generation_ia', etape: 'lancee' });
    try {
      setPreview(await generateQuiz(params, cfg));
      trackEvent(GESTES.OPERATION, { nom: 'generation_ia', etape: 'reussie' });
    } catch (e) {
      trackEvent(GESTES.OPERATION, { nom: 'generation_ia', etape: 'echouee' });
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  function tryDemo() {
    setError(null);
    setPreview(demoDraft(topic));
  }

  async function regenerate(index: number) {
    if (!preview) return;
    setError(null);
    setRegenIndex(index);
    try {
      const avoid = preview.questions
        .filter((_, i) => i !== index)
        .map(q => q.prompt);
      const fresh = await generateOneQuestion(params, cfg, avoid);
      setPreview({
        ...preview,
        questions: preview.questions.map((q, i) => (i === index ? fresh : q)),
      });
    } catch (e) {
      setError(err(e));
    } finally {
      setRegenIndex(null);
    }
  }

  function openInEditor() {
    if (!preview) return;
    saveDraft(preview);
    nav('/create/new');
  }

  /* ---------- écran d'aperçu ---------- */
  if (preview) {
    return (
      <Screen>
        <BackButton onClick={() => setPreview(null)}>
          {t('ai.editParams')}
        </BackButton>
        <h1 className="font-display text-3xl">{preview.title}</h1>
        <p className="mt-1 text-sm text-white/60">
          {t('ai.previewSub', { n: preview.questions.length })}
        </p>

        {error ? (
          <p className="mt-4 rounded-xl bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-3">
          {preview.questions.map((q, i) => (
            <Card key={q.id} className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold">
                  {i + 1}. {q.prompt}
                </p>
                <Button
                  variant="ghost"
                  {...guard.disabledProps}
                  onClick={guard.wrap(() => void regenerate(i))}
                  disabled={regenIndex !== null}
                  aria-label={t('ai.regenAria', { n: i + 1 })}
                  compact
                  className="shrink-0"
                >
                  <RefreshCw
                    className={`size-4 ${regenIndex === i ? 'animate-spin' : ''}`}
                  />
                </Button>
              </div>
              <p className="inline-flex items-center gap-1 text-sm text-answer-green">
                <Check className="size-4" /> {correctLabel(q, t)}
              </p>
            </Card>
          ))}
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <Button full onClick={openInEditor}>
            <Pencil className="size-5" /> {t('ai.openEditor')}
          </Button>
        </div>
      </Screen>
    );
  }

  /* ---------- écran de paramètres ---------- */
  return (
    <Screen>
      <BackButton onClick={() => nav('/create')}>{t('common.back')}</BackButton>

      <h1 className="flex items-center gap-2 font-display text-3xl">
        <Sparkles className="size-7 text-brand" /> {t('ai.title')}
      </h1>
      <p className="mt-2 text-sm text-white/60">{t('ai.subtitle')}</p>

      <div className="mt-6 flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-white/60">{t('ai.topic')}</span>
          <input
            value={topic}
            maxLength={200}
            onChange={e => setTopic(e.target.value)}
            placeholder={t('ai.topicPlaceholder')}
            aria-label={t('ai.topicAria')}
            className={field}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm text-white/60">{t('ai.fromText')}</span>
          <textarea
            value={sourceText}
            maxLength={6000}
            onChange={e => setSourceText(e.target.value)}
            placeholder={t('ai.sourceTextPlaceholder')}
            aria-label={t('ai.sourceTextAria')}
            rows={4}
            className={`${field} resize-y`}
          />
        </label>

        <div className="flex flex-wrap gap-3">
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-sm text-white/60">{t('ai.questions')}</span>
            <select
              value={count}
              onChange={e => setCount(Number(e.target.value))}
              aria-label={t('ai.questionsAria')}
              className={field}
            >
              {[3, 5, 8, 10].map(n => (
                <option key={n} value={n} className="bg-[#1a1230]">
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-sm text-white/60">{t('ai.difficulty')}</span>
            <select
              value={difficulty}
              onChange={e => setDifficulty(e.target.value as Difficulty)}
              aria-label={t('ai.difficulty')}
              className={`${field} capitalize`}
            >
              {DIFFICULTIES.map(d => (
                <option key={d} value={d} className="bg-[#1a1230] capitalize">
                  {t(DIFF_KEY[d])}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-sm text-white/60">{t('ai.language')}</span>
            <select
              value={language}
              onChange={e => setLanguage(e.target.value)}
              aria-label={t('ai.language')}
              className={`${field} capitalize`}
            >
              {LANGS.map(({ code }) => (
                <option
                  key={code}
                  value={LANGUAGES[code]}
                  className="bg-[#1a1230] capitalize"
                >
                  {languageNames.of(code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      {guard.reason ? (
        <p
          role="status"
          className="mt-4 rounded-xl bg-amber-500/20 px-4 py-2 text-sm text-amber-100"
        >
          {guard.reason}
        </p>
      ) : null}

      <div className="mt-5 flex flex-col gap-2">
        <Button
          full
          {...guard.disabledProps}
          onClick={guard.wrap(generate)}
          disabled={busy}
        >
          <Sparkles className="size-5" /> {t('ai.generate')}
        </Button>
        {/* PAS de garde ici : la démo est locale, elle marche hors ligne. */}
        <Button full variant="ghost" onClick={tryDemo} disabled={busy}>
          {t('ai.tryDemo')}
        </Button>
      </div>

      {busy ? <Spinner label={t('ai.generating')} /> : null}

      <Card className="mt-8 flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-white/50">
          <KeyRound className="size-4" /> {t('ai.apiKey')}
        </h2>

        <div className="flex flex-wrap gap-2">
          {PROVIDERS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setProvider(p.id)}
              aria-pressed={provider === p.id}
              className={`min-h-11 rounded-xl px-3 text-sm ring-1 transition ${
                provider === p.id
                  ? 'bg-brand text-white ring-brand'
                  : 'bg-white/5 text-white/70 ring-white/15 hover:bg-white/10'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <input
          type="password"
          value={apiKey}
          onChange={e => setKey(provider, e.target.value)}
          placeholder={t('ai.keyPlaceholder', {
            provider: provider === 'gemini' ? 'Gemini' : 'Anthropic',
          })}
          aria-label={t('ai.apiKeyAria')}
          autoComplete="off"
          className={field}
        />
        <label className="flex flex-col gap-1">
          <span className="text-sm text-white/60">{t('ai.model')}</span>
          <select
            value={manualModel ? MANUAL : effectiveModel(provider, models)}
            onChange={e => pickModel(e.target.value)}
            className={field}
          >
            {KNOWN_MODELS[provider].map(m => (
              <option key={m} value={m} className="bg-[#1a1230]">
                {m === DEFAULT_MODELS[provider]
                  ? t('ai.modelDefault', { model: m })
                  : m}
              </option>
            ))}
            <option value={MANUAL} className="bg-[#1a1230]">
              {t('ai.modelManual')}
            </option>
          </select>
        </label>
        {manualModel ? (
          <input
            value={models[provider] ?? ''}
            onChange={e => {
              // Fige le mode : taper un nom connu ne doit pas fermer le champ.
              setManual(m => ({ ...m, [provider]: true }));
              setModel(provider, e.target.value);
            }}
            placeholder={t('ai.modelPlaceholder', {
              model: DEFAULT_MODELS[provider],
            })}
            aria-label={t('ai.modelAria')}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className={field}
          />
        ) : null}

        <p className="text-xs text-white/60">
          {t('ai.modelUsed', {
            model: effectiveModel(provider, models),
            provider: provider === 'gemini' ? 'Google' : 'Anthropic',
          })}
        </p>
        <a
          href={KEY_HELP[provider].url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1 text-sm text-brand-soft hover:underline"
        >
          {t('ai.getKey', { label: KEY_HELP[provider].label })}
          <ExternalLink className="size-3" />
        </a>
      </Card>
    </Screen>
  );
}
