/**
 * Sauvegarde en ligne de la bibliothèque de quiz.
 *
 * Les Rules laissent n'importe qui LIRE la collection `quizzes`, et un quiz
 * contient ses bonnes réponses : la copie est donc chiffrée ici, avant l'envoi.
 * Le code de récupération EST la clé. Il ne quitte pas l'appareil ; le serveur
 * n'en connaît qu'une empreinte, qui sert d'adresse au document.
 *
 * Un compte est anonyme et propre à un navigateur : c'est le code, pas le
 * compte, qui permet de retrouver ses quiz ailleurs.
 */
import { quizSchema, type Quiz } from '@shared/contracts';
import { AppError } from './appError';
import { quizContentKey } from './quizIo';

const IV_BYTES = 12;
/** Un document Firestore plafonne à 1 Mio, champs compris. */
const MAX_SEALED = 1_000_000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), c => c.charCodeAt(0));

export function newBackupCode(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function secretOf(code: string) {
  if (!/^[\w-]{22}$/.test(code)) throw new AppError('err.backupCode');
  return fromBase64(`${code.replaceAll('-', '+').replaceAll('_', '/')}==`);
}

const keyOf = (code: string) =>
  crypto.subtle.importKey('raw', secretOf(code), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);

/** Empreinte d'un texte, en hexadécimal. */
export async function fingerprint(text: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(hash), b =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/** Adresse du document : déduite du code, sans permettre de le retrouver. */
export function backupId(code: string): Promise<string> {
  secretOf(code);
  return fingerprint(`mister-qowa:${code}`);
}

export async function sealQuizzes(
  quizzes: Quiz[],
  code: string
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await keyOf(code),
    new TextEncoder().encode(JSON.stringify(quizzes))
  );
  const text = toBase64(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
  if (text.length > MAX_SEALED) throw new AppError('err.backupTooBig');
  return text;
}

export async function openQuizzes(
  sealed: string,
  code: string
): Promise<Quiz[]> {
  const key = await keyOf(code);
  try {
    const bytes = fromBase64(sealed);
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES) },
      key,
      bytes.slice(IV_BYTES)
    );
    return quizSchema
      .array()
      .parse(JSON.parse(new TextDecoder().decode(clear)));
  } catch {
    // Copie altérée, ou écrite par une version que celle-ci ne sait pas lire.
    throw new AppError('err.backupUnreadable');
  }
}

/**
 * Les quiz récupérés qui manquent ici. Rien n'est remplacé : un quiz modifié des
 * deux côtés donne deux quiz, plutôt que d'en perdre un.
 */
export function missingQuizzes(mine: Quiz[], restored: Quiz[]): Quiz[] {
  const known = new Set(mine.map(quizContentKey));
  const ids = new Set(mine.map(q => q.id));
  return restored
    .filter(q => !known.has(quizContentKey(q)))
    .map(q => (ids.has(q.id) ? { ...q, id: crypto.randomUUID() } : q));
}
