import {
  ReCaptchaEnterpriseProvider,
  type AppCheckToken,
} from 'firebase/app-check';

/**
 * Au-delà, on joue sans jeton : mieux vaut non vérifié que figé. Reste SOUS les
 * 8 s après lesquelles Play, Host et Projection annoncent « Partie introuvable ».
 */
export const ATTENTE_MAX_MS = 5_000;

/** `getToken` existe sur la classe du SDK, mais ses types publics la taisent. */
type AvecJeton = { getToken(): Promise<AppCheckToken> };
const jetonDeGoogle = (provider: ReCaptchaEnterpriseProvider) =>
  (ReCaptchaEnterpriseProvider.prototype as unknown as AvecJeton).getToken.call(
    provider
  );

/**
 * reCAPTCHA Enterprise, sans l'attendre plus de quelques secondes.
 *
 * La base et l'authentification attendent le jeton App Check AVANT de se
 * connecter, et le SDK lui laisse 60 s. Un bloqueur de publicité refuse tout de
 * suite : sans effet. Un réseau qui ignore google.com sans répondre figeait le
 * jeu une minute, puis la partie passait pour introuvable.
 *
 * La demande à Google est PARTAGÉE et laissée en vie après le renoncement : tant
 * qu'elle reste muette, les suivantes n'attendent plus, et dès qu'elle aboutit
 * la prochaine repart normalement.
 */
export class PatientProvider extends ReCaptchaEnterpriseProvider {
  private enCours: { jeton: Promise<AppCheckToken>; limite: number } | null =
    null;

  getToken(): Promise<AppCheckToken> {
    if (!this.enCours) {
      const demande = {
        jeton: jetonDeGoogle(this),
        limite: Date.now() + ATTENTE_MAX_MS,
      };
      const fini = () => {
        this.enCours = null;
      };
      demande.jeton.then(fini, fini);
      this.enCours = demande;
    }
    const { jeton, limite } = this.enCours;
    return new Promise((resolve, reject) => {
      const minuteur = setTimeout(
        () => reject(new Error('reCAPTCHA ne répond pas')),
        Math.max(0, limite - Date.now())
      );
      jeton.then(resolve, reject).finally(() => clearTimeout(minuteur));
    });
  }
}
