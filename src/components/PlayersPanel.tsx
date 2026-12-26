import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { ConfirmDialog } from '@mister-guiiug/dev-pwa-config/react/confirm-dialog';
import type { Player } from '@shared/contracts';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { useT } from '../i18n';

/** Les joueurs de la salle, chacun avec son bouton d'exclusion (vue host). */
export function PlayerChips({
  players,
  onKick,
}: {
  players: Record<string, Player>;
  onKick: (uid: string) => void;
}) {
  const t = useT();
  const guard = useNetworkGuard();
  return (
    <div className="flex max-h-40 max-w-full flex-wrap justify-center gap-2 overflow-auto">
      {Object.entries(players).map(([uid, p]) => (
        <span
          key={uid}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 pl-3 text-sm"
        >
          {p.avatar ? <span aria-hidden>{p.avatar}</span> : null}
          <span className="truncate">{p.pseudo}</span>
          <button
            type="button"
            {...guard.disabledProps}
            onClick={guard.wrap(() => onKick(uid))}
            aria-label={t('host.kickAria', { pseudo: p.pseudo })}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-white/60 hover:bg-rose-500/30 hover:text-rose-200 aria-disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </span>
      ))}
    </div>
  );
}

/**
 * En cours de partie : le code, pour un retardataire, et les joueurs. Replié,
 * et l'exclusion se confirme : en jeu, elle fait perdre un score.
 */
export function PlayersPanel({
  pin,
  players,
  onKick,
}: {
  pin: string | null;
  players: Record<string, Player>;
  onKick: (uid: string) => void;
}) {
  const t = useT();
  const [asked, setAsked] = useState<string | null>(null);
  const target = asked ? players[asked] : undefined;
  return (
    <details className="group rounded-2xl bg-white/5 text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-white/70 [&::-webkit-details-marker]:hidden">
        {t('host.playersPanel', { n: Object.keys(players).length })}
        <ChevronDown className="size-4 transition group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3">
        {pin ? (
          <p className="text-center text-white/70">
            {t('pin.label')}{' '}
            <span className="font-display tabular-nums text-white">{pin}</span>
          </p>
        ) : null}
        <PlayerChips players={players} onKick={setAsked} />
      </div>
      {asked && target ? (
        <ConfirmDialog
          open
          title={t('host.kickTitle', { pseudo: target.pseudo })}
          message={t('host.kickMsg')}
          confirmLabel={t('host.kickConfirm')}
          cancelLabel={t('common.cancel')}
          destructive
          onConfirm={() => {
            onKick(asked);
            setAsked(null);
          }}
          onCancel={() => setAsked(null)}
        />
      ) : null}
    </details>
  );
}
