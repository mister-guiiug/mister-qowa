import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Play,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Download,
  Upload,
  Sparkles,
  Search,
  ArrowDownAZ,
  Clock,
  FileText,
} from 'lucide-react';
import { OnlineBackup } from '../components/OnlineBackup';
import { Screen, BackButton, Button, Card, Spinner } from '../lib/ui';
import { ConfirmDialog } from '@mister-guiiug/dev-pwa-config/react/confirm-dialog';
import { DEMO_QUIZZES } from '@shared/seed';
import type { Quiz } from '@shared/contracts';
import { closeSession, createSession } from '../firebase/api';
import { useGameStore } from '../store/gameStore';
import { useQuizLibrary } from '../store/quizStore';
import {
  duplicateQuiz,
  exportQuiz,
  importQuizFile,
  findDuplicate,
} from '../lib/quizIo';
import { makeTeams } from '@shared/teams';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { useErr, useT } from '../i18n';

export function Create() {
  const t = useT();
  const err = useErr();
  const nav = useNavigate();
  const setHost = useGameStore(s => s.setHost);
  const myQuizzes = useQuizLibrary(s => s.quizzes);
  const upsert = useQuizLibrary(s => s.upsert);
  const remove = useQuizLibrary(s => s.remove);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [teamMode, setTeamMode] = useState(false);
  const [teamCount, setTeamCount] = useState(2);
  const [elimination, setElimination] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Quiz | null>(null);
  const [search, setSearch] = useState('');
  const [sortAz, setSortAz] = useState(false);
  // Héberger, c'est CRÉER une session RTDB : rien à faire hors ligne. Le reste de
  // cet écran (bibliothèque, duplication, export, import, édition) est local et
  // ne bouge pas d'un pouce.
  const guard = useNetworkGuard();

  // Filtre par titre + tri (récent par createdAt / alphabétique).
  const shownQuizzes = myQuizzes
    .filter(q => q.title.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) =>
      sortAz
        ? a.title.localeCompare(b.title)
        : (b.createdAt ?? 0) - (a.createdAt ?? 0)
    );

  async function host(quiz: Quiz) {
    setBusy(quiz.id);
    setError(null);
    try {
      // Une salle à la fois : la précédente resterait ouverte, son code occupé.
      const last = useGameStore.getState();
      if (last.role === 'host' && last.sessionId)
        closeSession(last.sessionId, last.pin).catch(() => undefined);
      const { sessionId, pin } = await createSession(
        quiz,
        teamMode ? makeTeams(teamCount) : undefined,
        { elimination }
      );
      setHost({ sessionId, pin, quiz });
      nav(`/host/${sessionId}`);
    } catch (e) {
      setError(err(e));
      setBusy(null);
    }
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const imported = await importQuizFile(file);
      const dup = findDuplicate(imported, myQuizzes);
      if (dup) {
        setError(t('create.duplicateExists', { title: dup.title }));
        return;
      }
      upsert(imported);
    } catch (e) {
      setError(err(e));
    }
  }

  return (
    <Screen>
      <BackButton onClick={() => nav('/')}>{t('common.home')}</BackButton>

      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 font-display text-3xl">{t('create.title')}</h1>
        <Button className="shrink-0" onClick={() => nav('/create/new')}>
          <Plus className="size-4" /> {t('create.new')}
        </Button>
      </div>

      {/* Les autres façons d'obtenir un quiz, sur leur propre rangée : à côté
          du titre, elles élargissaient la page au-delà d'un téléphone. */}
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={e => {
            void onImport(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Button
          compact
          className="flex-auto"
          variant="ghost"
          onClick={() => fileRef.current?.click()}
          aria-label={t('create.importAria')}
        >
          <Upload className="size-4 shrink-0" /> {t('create.importShort')}
        </Button>
        <Button
          compact
          className="flex-auto"
          variant="ghost"
          onClick={() => nav('/create/text')}
          aria-label={t('create.textImportAria')}
        >
          <FileText className="size-4 shrink-0" /> {t('create.textImportShort')}
        </Button>
        <Button
          compact
          className="flex-auto"
          variant="ghost"
          onClick={() => nav('/create/ai')}
          aria-label={t('create.aiAria')}
        >
          <Sparkles className="size-4 shrink-0" /> {t('create.aiShort')}
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 rounded-2xl bg-white/5 px-4 py-1 text-sm">
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={teamMode}
            onChange={e => setTeamMode(e.target.checked)}
            className="size-5 accent-brand"
          />
          {t('create.teamMode')}
        </label>
        {teamMode ? (
          <select
            value={teamCount}
            onChange={e => setTeamCount(Number(e.target.value))}
            aria-label={t('create.teamsCountAria')}
            className="min-h-11 rounded-xl bg-white/10 px-3 text-base outline-none ring-1 ring-white/15"
          >
            {[2, 3, 4].map(n => (
              <option key={n} value={n} className="bg-[#1a1230]">
                {t('create.teamsOption', { n })}
              </option>
            ))}
          </select>
        ) : null}
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={elimination}
            onChange={e => setElimination(e.target.checked)}
            className="size-5 accent-brand"
          />
          {t('create.eliminationMode')}
        </label>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      {/* Le motif du blocage, à côté des boutons grisés : un bouton inerte qui
          ne dit pas POURQUOI est le défaut que `useActionGuard` corrige. */}
      {guard.reason ? (
        <p
          role="status"
          className="mt-4 rounded-xl bg-amber-500/20 px-4 py-2 text-sm text-amber-100"
        >
          {guard.reason}
        </p>
      ) : null}

      {myQuizzes.length > 0 ? (
        <section className="mt-6">
          <h2 className="mb-2 text-sm uppercase tracking-widest text-white/60">
            {t('create.myQuizzes')}
          </h2>
          {myQuizzes.length > 4 ? (
            <div className="mb-3 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/60" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={t('create.searchPlaceholder')}
                  aria-label={t('create.searchPlaceholder')}
                  className="w-full rounded-xl bg-white/10 py-2.5 pl-9 pr-3 text-base outline-none ring-1 ring-white/15 focus:ring-brand"
                />
              </div>
              <button
                type="button"
                onClick={() => setSortAz(v => !v)}
                aria-pressed={sortAz}
                className="inline-flex items-center min-h-11 gap-1.5 rounded-xl bg-white/10 px-3 text-sm ring-1 ring-white/15 hover:bg-white/15"
              >
                {sortAz ? (
                  <ArrowDownAZ className="size-4" />
                ) : (
                  <Clock className="size-4" />
                )}
                {sortAz ? t('create.sortAz') : t('create.sortRecent')}
              </button>
            </div>
          ) : null}
          <div className="flex flex-col gap-3">
            {shownQuizzes.map(q => (
              <Card key={q.id} className="flex flex-col gap-3">
                <div>
                  <p className="font-semibold">{q.title}</p>
                  <p className="text-sm text-white/60">
                    {t('create.questionsCount', { n: q.questions.length })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    {...guard.disabledProps}
                    onClick={guard.wrap(() => host(q))}
                    disabled={busy !== null}
                    className="basis-full sm:flex-1 sm:basis-auto"
                  >
                    <Play className="size-4" /> {t('create.launch')}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => nav(`/create/${q.id}`)}
                    aria-label={t('create.editAria')}
                    className="flex-1 sm:flex-none"
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      upsert(
                        duplicateQuiz(
                          q,
                          t('create.copyTitle', { title: q.title })
                        )
                      )
                    }
                    aria-label={t('create.duplicateAria')}
                    className="flex-1 sm:flex-none"
                  >
                    <Copy className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => exportQuiz(q)}
                    aria-label={t('create.exportAria')}
                    className="flex-1 sm:flex-none"
                  >
                    <Download className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setPendingDelete(q)}
                    aria-label={t('create.deleteAria')}
                    className="flex-1 sm:flex-none"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <OnlineBackup />

      <section className="mt-6">
        <h2 className="mb-2 text-sm uppercase tracking-widest text-white/60">
          {t('create.demoQuizzes')}
        </h2>
        <div className="flex flex-col gap-3">
          {DEMO_QUIZZES.map(q => (
            <Card
              key={q.id}
              className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div>
                <p className="font-semibold">{q.title}</p>
                <p className="text-sm text-white/60">
                  {t('create.questionsCount', { n: q.questions.length })}
                  {q.description ? ` · ${q.description}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  variant="ghost"
                  onClick={() =>
                    upsert(
                      duplicateQuiz(
                        q,
                        t('create.copyTitle', { title: q.title })
                      )
                    )
                  }
                  aria-label={t('create.copyToMineAria')}
                >
                  <Copy className="size-4" />
                </Button>
                <Button
                  {...guard.disabledProps}
                  onClick={guard.wrap(() => host(q))}
                  disabled={busy !== null}
                  className="flex-1"
                >
                  <Play className="size-4" /> {t('create.launch')}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {busy ? <Spinner label={t('create.creating')} /> : null}

      {/* ConfirmDialog du socle : mêmes rôle/focus que la copie locale
          (alertdialog, focus initial sur Annuler, Échap et fond annulent),
          plus piège de focus et verrou de scroll. Libellés passés en props :
          l'i18n reste celui de l'app. */}
      {pendingDelete ? (
        <ConfirmDialog
          open
          title={t('create.deleteTitle', { title: pendingDelete.title })}
          message={t('create.deleteMsg')}
          confirmLabel={t('create.deleteAria')}
          cancelLabel={t('common.cancel')}
          destructive
          onConfirm={() => {
            remove(pendingDelete.id);
            setPendingDelete(null);
          }}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}
    </Screen>
  );
}
