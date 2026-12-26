import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CE QUE CE TEST TIENT : reCAPTCHA qui ne répond pas n'empêche pas de jouer.
 *
 * Le SDK laisse 60 s à un jeton App Check, et la base comme l'authentification
 * l'attendent AVANT de se connecter. Sur un réseau qui ignore google.com sans
 * refuser (écoles, entreprises), rejoindre une partie restait figé une minute
 * puis annonçait « Partie introuvable ». Mesuré le 26/12/2026.
 */
const google = vi.hoisted(() => ({ getToken: vi.fn() }));

vi.mock('firebase/app-check', () => ({
  ReCaptchaEnterpriseProvider: class {
    getToken(...args: unknown[]) {
      return google.getToken(...args);
    }
  },
}));

import { ATTENTE_MAX_MS, PatientProvider } from './appCheckProvider';

const jeton = { token: 'jeton', expireTimeMillis: 1, issuedAtTimeMillis: 0 };
const muet = () => new Promise<never>(() => {});

beforeEach(() => {
  vi.useFakeTimers();
  google.getToken.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('PatientProvider', () => {
  it('rend le jeton de Google quand il arrive', async () => {
    google.getToken.mockResolvedValue(jeton);
    await expect(new PatientProvider('cle').getToken()).resolves.toBe(jeton);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('transmet l’échec de Google sans attendre', async () => {
    google.getToken.mockRejectedValue(new Error('bloqué'));
    await expect(new PatientProvider('cle').getToken()).rejects.toThrow(
      'bloqué'
    );
  });

  it('renonce après le délai quand Google ne répond pas', async () => {
    google.getToken.mockImplementation(muet);
    const issue = vi.fn();
    new PatientProvider('cle').getToken().catch(issue);
    await vi.advanceTimersByTimeAsync(ATTENTE_MAX_MS - 1);
    expect(issue).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(issue).toHaveBeenCalledOnce();
  });

  it('ne fait pas repayer l’attente aux demandes suivantes', async () => {
    google.getToken.mockImplementation(muet);
    const provider = new PatientProvider('cle');
    provider.getToken().catch(() => {});
    await vi.advanceTimersByTimeAsync(ATTENTE_MAX_MS);
    const issue = vi.fn();
    provider.getToken().catch(issue);
    await vi.advanceTimersByTimeAsync(0);
    expect(issue).toHaveBeenCalledOnce();
  });

  it('repart d’un délai entier une fois Google revenu', async () => {
    let repondre!: (j: typeof jeton) => void;
    google.getToken.mockImplementation(() => new Promise(r => (repondre = r)));
    const provider = new PatientProvider('cle');
    provider.getToken().catch(() => {});
    await vi.advanceTimersByTimeAsync(ATTENTE_MAX_MS);
    repondre(jeton);
    await vi.advanceTimersByTimeAsync(0);

    // Google répond de nouveau, en une seconde : la demande suivante l'attend.
    google.getToken.mockImplementation(
      () => new Promise(r => setTimeout(() => r(jeton), 1_000))
    );
    const suivant = provider.getToken();
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(suivant).resolves.toBe(jeton);
  });
});
