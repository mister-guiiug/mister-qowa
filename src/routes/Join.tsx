import { useState, type FormEvent } from 'react';
import { GESTES, trackEvent } from '@mister-guiiug/dev-pwa-config/analytics';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Screen, BackButton, Button } from '../lib/ui';
import { closeSession, lookupSession, joinSession } from '../firebase/api';
import { useGameStore } from '../store/gameStore';
import { useProfile } from '../store/profileStore';
import { PIN_LENGTH, MAX_PSEUDO_LEN } from '@shared/gameState';
import { AVATARS } from '@shared/avatars';
import type { Team } from '@shared/teams';
import { normalizeCode } from '@mister-guiiug/dev-pwa-config/pairing';
import { useNetworkGuard } from '../hooks/useNetworkGuard';
import { useErr, useT } from '../i18n';
import { teamName } from '../lib/labels';

/** Saisie ou deep-link `?pin=` → chiffres seuls, bornés à PIN_LENGTH. */
const toPin = (raw: string) =>
  normalizeCode(raw, { alphabet: 'numeric', maxLength: PIN_LENGTH });

export function Join() {
  const t = useT();
  const err = useErr();
  const nav = useNavigate();
  const setPlayer = useGameStore(s => s.setPlayer);
  const profile = useProfile(s => s.profile);
  const setIdentity = useProfile(s => s.setIdentity);
  const [searchParams] = useSearchParams();
  const [pin, setPin] = useState(() => toPin(searchParams.get('pin') ?? ''));
  // Pré-remplissage depuis le profil local (rejoindre en 1 tap au retour).
  const [pseudo, setPseudo] = useState(profile.pseudo);
  const [avatar, setAvatar] = useState<string>(profile.avatar || AVATARS[0]);
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = pin.length === PIN_LENGTH && pseudo.trim().length > 0;
  // Rejoindre une partie EN DIRECT : sans réseau, il n'y a rien à rejoindre.
  const guard = useNetworkGuard();

  async function go(teamId?: string) {
    setBusy(true);
    setError(null);
    try {
      const { sessionId, player } = await joinSession(
        pin,
        pseudo.trim(),
        teamId,
        avatar
      );
      // Un hôte qui rejoint une autre partie abandonne la sienne : on la ferme.
      const last = useGameStore.getState();
      if (last.role === 'host' && last.sessionId)
        closeSession(last.sessionId, last.pin).catch(() => undefined);
      setPlayer({ sessionId, pin, player });
      setIdentity(pseudo.trim(), avatar); // mémorise pour la prochaine fois
      /*
       * REJOINDRE UNE PARTIE, UNE FOIS QUE C'EST FAIT. Après `joinSession`,
       * qui lève sur un PIN inconnu ou une session fermée : compter le clic
       * gonflerait le chiffre de toutes les tentatives ratées.
       *
       * NI LE PIN, NI LE PSEUDO. Le PIN est l'identifiant que les joueurs se
       * partagent — c'est exactement le type de valeur que `mister-puzzle`
       * refuse déjà d'envoyer comme chemin de page. Le pseudo est saisi.
       */
      trackEvent(GESTES.PARTIE, { etape: 'demarree', role: 'joueur' });
      nav(`/play/${sessionId}`);
    } catch (e) {
      setError(err(e));
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    // La touche Entrée soumet le formulaire SANS passer par le bouton : le garde
    // doit donc aussi tenir ici, pas seulement sur `disabledProps`.
    if (!ready || !guard.allowed) return;
    setBusy(true);
    setError(null);
    try {
      const { teams: t } = await lookupSession(pin);
      if (t && t.length) {
        setTeams(t);
        setBusy(false);
      } else {
        await go();
      }
    } catch (e2) {
      setError(err(e2));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <BackButton onClick={() => (teams ? setTeams(null) : nav('/'))}>
        {teams ? t('common.back') : t('common.home')}
      </BackButton>
      <h1 className="font-display text-3xl">{t('join.title')}</h1>

      {teams ? (
        <div className="mt-6 flex flex-col gap-3">
          <p className="text-white/60">{t('join.pickTeam', { pseudo })}</p>
          {teams.map(team => (
            <button
              key={team.id}
              type="button"
              disabled={busy}
              {...guard.disabledProps}
              onClick={guard.wrap(() => void go(team.id))}
              className="rounded-2xl px-4 py-3 text-left text-lg font-bold text-white shadow-lg transition active:scale-[.98] disabled:opacity-60 aria-disabled:opacity-60"
              style={{ background: team.color }}
            >
              {teamName(team.id, team.name, t)}
            </button>
          ))}
          {error ? (
            <p className="rounded-xl bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
              {error}
            </p>
          ) : null}
          {guard.reason ? (
            <p
              role="status"
              className="rounded-xl bg-amber-500/20 px-4 py-2 text-sm text-amber-100"
            >
              {guard.reason}
            </p>
          ) : null}
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-white/60">{t('join.pinLabel')}</span>
            {/* Un seul input réel (transparent, au-dessus) pilote 8 cases visuelles :
                préserve collage, autofill et lecteurs d'écran. */}
            <div className="relative rounded-xl outline-offset-4 outline-brand-soft focus-within:outline-3">
              <input
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={e => setPin(toPin(e.target.value))}
                aria-label={t('join.pinAria', {
                  n: pin.length,
                  total: PIN_LENGTH,
                })}
                className="absolute inset-0 z-10 w-full cursor-pointer text-transparent caret-transparent opacity-0"
              />
              <div aria-hidden className="flex justify-between gap-1.5">
                {Array.from({ length: PIN_LENGTH }, (_, i) => (
                  <div
                    key={i}
                    className={`flex h-12 flex-1 items-center justify-center rounded-xl font-display text-xl tabular-nums ring-1 transition ${
                      pin.length === PIN_LENGTH
                        ? 'bg-answer-green/15 ring-answer-green'
                        : i < pin.length
                          ? 'bg-white/10 ring-brand'
                          : 'bg-white/5 ring-white/15'
                    }`}
                  >
                    {pin[i] ?? ''}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-white/60">
              {t('join.pseudoLabel')}
            </span>
            <input
              value={pseudo}
              maxLength={MAX_PSEUDO_LEN}
              onChange={e => setPseudo(e.target.value)}
              placeholder={t('join.pseudoPlaceholder')}
              className="rounded-2xl bg-white/10 px-4 py-3 text-lg outline-none ring-1 ring-white/15 focus:ring-brand"
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-sm text-white/60">
              {t('join.avatarLabel')}
            </span>
            <div className="grid max-w-sm grid-cols-6 gap-2">
              {AVATARS.map(a => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAvatar(a)}
                  aria-pressed={avatar === a}
                  aria-label={t('join.avatarAria', { a })}
                  className={`flex aspect-square items-center justify-center rounded-xl text-2xl ring-1 transition ${
                    avatar === a
                      ? 'bg-brand/30 ring-brand'
                      : 'bg-white/5 ring-white/15 hover:bg-white/10'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <p className="rounded-xl bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
              {error}
            </p>
          ) : null}
          {guard.reason ? (
            <p
              role="status"
              className="rounded-xl bg-amber-500/20 px-4 py-2 text-sm text-amber-100"
            >
              {guard.reason}
            </p>
          ) : null}

          <Button
            type="submit"
            full
            disabled={!ready || busy}
            {...guard.disabledProps}
          >
            {busy ? t('common.connecting') : t('join.submit')}
          </Button>
        </form>
      )}
    </Screen>
  );
}
