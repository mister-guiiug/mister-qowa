import { useEffect, useState } from 'react';
import { ChevronDown, CloudUpload, Copy } from 'lucide-react';
import { ConfirmDialog } from '@mister-guiiug/dev-pwa-config/react/confirm-dialog';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { useErr, useT } from '../i18n';
import { AppError } from '../lib/appError';
import {
  backupId,
  fingerprint,
  missingQuizzes,
  newBackupCode,
  openQuizzes,
  sealQuizzes,
} from '../lib/quizBackup';
import { Button } from '../lib/ui';
import { useQuizBackup, useQuizLibrary } from '../store/quizStore';

// Firestore à la demande : cet écran s'ouvre sans lui.
const remote = () => import('../firebase/fs');

/** Envoie la bibliothèque sous ce code, sauf si la copie en ligne est à jour. */
async function save(code: string): Promise<void> {
  const { quizzes } = useQuizLibrary.getState();
  // Une bibliothèque vidée n'écrase pas la dernière copie.
  if (quizzes.length === 0) return;
  const print = await fingerprint(JSON.stringify(quizzes));
  if (useQuizBackup.getState().saved === print) return;
  const [id, sealed] = await Promise.all([
    backupId(code),
    sealQuizzes(quizzes, code),
  ]);
  await (await remote()).saveBackup(id, sealed);
  useQuizBackup.setState({ code, saved: print });
}

/** Sauvegarde des quiz en ligne, et récupération avec le code. */
export function OnlineBackup() {
  const t = useT();
  const err = useErr();
  const guard = useNetworkGuard();
  const quizzes = useQuizLibrary(s => s.quizzes);
  const code = useQuizBackup(s => s.code);
  const { busy, error, setError, run } = useAsyncAction();
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const online = guard.allowed;

  // Une fois activée, la copie suit chaque modification.
  useEffect(() => {
    if (!code || !online) return;
    let alive = true;
    save(code).then(
      () => alive && setError(null),
      e => alive && setError(err(e))
    );
    return () => {
      alive = false;
    };
  }, [code, quizzes, online, setError, err]);

  const act = (fn: () => Promise<string | null>) =>
    guard.wrap(() => {
      setDone(null);
      void run(async () => setDone(await fn()));
    });

  const restore = act(async () => {
    const wanted = typed.trim();
    const id = await backupId(wanted);
    const sealed = await (await remote()).readBackup(id);
    if (!sealed) throw new AppError('err.backupNotFound');
    const found = missingQuizzes(
      useQuizLibrary.getState().quizzes,
      await openQuizzes(sealed, wanted)
    );
    for (const q of found) useQuizLibrary.getState().upsert(q);
    setTyped('');
    return t('backup.restored', { n: found.length });
  });

  return (
    <details className="group mt-6 rounded-2xl bg-white/5 text-sm">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-semibold [&::-webkit-details-marker]:hidden">
        <CloudUpload className="size-4 shrink-0" />
        <span className="flex-1">
          {t(code ? 'backup.titleOn' : 'backup.title')}
        </span>
        <ChevronDown className="size-4 shrink-0 transition group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 px-4 pb-4">
        {code ? (
          <>
            <p className="text-white/70">{t('backup.keepCode')}</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-auto rounded-xl bg-white/10 px-3 py-3 text-center text-base break-all select-all">
                {code}
              </code>
              <Button
                compact
                variant="ghost"
                className="flex-auto"
                onClick={() =>
                  void run(async () => {
                    await navigator.clipboard.writeText(code);
                    setDone(t('backup.copied'));
                  })
                }
              >
                <Copy className="size-4" /> {t('backup.copy')}
              </Button>
            </div>
            <Button
              compact
              variant="ghost"
              disabled={busy}
              {...guard.disabledProps}
              onClick={guard.wrap(() => setAskDelete(true))}
            >
              {t('backup.delete')}
            </Button>
          </>
        ) : (
          <>
            <p className="text-white/70">{t('backup.intro')}</p>
            {quizzes.length > 0 ? (
              <Button
                disabled={busy}
                {...guard.disabledProps}
                onClick={act(async () => {
                  await save(newBackupCode());
                  return null;
                })}
              >
                {t('backup.start')}
              </Button>
            ) : null}
          </>
        )}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={e => {
            e.preventDefault();
            restore();
          }}
        >
          <input
            value={typed}
            onChange={e => setTyped(e.target.value)}
            placeholder={t('backup.codeLabel')}
            aria-label={t('backup.codeLabel')}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="min-h-12 min-w-0 flex-auto rounded-xl bg-white/10 px-3 text-base outline-none ring-1 ring-white/15 focus:ring-brand"
          />
          <Button
            type="submit"
            compact
            variant="ghost"
            className="flex-auto"
            disabled={busy || !typed.trim()}
            {...guard.disabledProps}
          >
            {t('backup.restore')}
          </Button>
        </form>
        <p role="status" className={error ? 'text-rose-200' : 'text-green-300'}>
          {error ?? done}
        </p>
      </div>
      {askDelete && code ? (
        <ConfirmDialog
          open
          title={t('backup.deleteTitle')}
          message={t('backup.deleteMsg')}
          confirmLabel={t('create.deleteAria')}
          cancelLabel={t('common.cancel')}
          destructive
          onConfirm={() => {
            setAskDelete(false);
            act(async () => {
              await (await remote()).deleteBackup(await backupId(code));
              useQuizBackup.setState({ code: null, saved: null });
              return null;
            })();
          }}
          onCancel={() => setAskDelete(false)}
        />
      ) : null}
    </details>
  );
}
