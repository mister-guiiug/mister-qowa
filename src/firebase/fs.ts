/**
 * Frontière Firestore UNIQUE, chargée à la demande (`await import("./fs")`) :
 * Firestore ne sert qu'à l'historique (archive endGame + lecture History),
 * il sort donc du chemin critique de démarrage et du chunk Firebase commun.
 */
import { getApp } from 'firebase/app';
import {
  initializeFirestore,
  persistentLocalCache,
  connectFirestoreEmulator,
  collection,
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
  getDocs,
  deleteDoc,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { ensureAuth } from './app';

let fs: Firestore | undefined;

function getFs(): Firestore {
  if (!fs) {
    // Cache offline (IndexedDB) : historique consultable hors-ligne.
    fs = initializeFirestore(getApp(), { localCache: persistentLocalCache() });
    if (import.meta.env.VITE_USE_EMULATOR === '1') {
      connectFirestoreEmulator(fs, '127.0.0.1', 8080);
    }
  }
  return fs;
}

/** Archive un résultat de partie (best-effort, appelé par endGame). */
export async function saveResult(
  sessionId: string,
  data: Record<string, unknown>
): Promise<void> {
  await setDoc(doc(getFs(), 'results', sessionId), data);
}

/** Résultats des parties hébergées par l'utilisateur courant. */
export async function fetchResults<T>(): Promise<(T & { id: string })[]> {
  const user = await ensureAuth();
  const snap = await getDocs(
    query(collection(getFs(), 'results'), where('hostUid', '==', user.uid))
  );
  const rows: (T & { id: string })[] = [];
  snap.forEach(d => rows.push({ id: d.id, ...(d.data() as T) }));
  return rows;
}

/** Écrit la copie chiffrée de la bibliothèque de quiz (`lib/quizBackup`). */
export async function saveBackup(id: string, sealed: string): Promise<void> {
  const user = await ensureAuth();
  await setDoc(doc(getFs(), 'quizzes', id), {
    ownerUid: user.uid,
    sealed,
    updatedAt: serverTimestamp(),
  });
}

export async function readBackup(id: string): Promise<string | null> {
  // La lecture est publique, mais c'est ce qui démarre Firebase : sur un
  // appareil neuf, rien ne l'a encore fait.
  await ensureAuth();
  const sealed: unknown = (await getDoc(doc(getFs(), 'quizzes', id))).get(
    'sealed'
  );
  return typeof sealed === 'string' ? sealed : null;
}

export async function deleteBackup(id: string): Promise<void> {
  await ensureAuth();
  await deleteDoc(doc(getFs(), 'quizzes', id));
}

/**
 * Efface TOUS les documents Firestore de l'utilisateur, et renvoie combien.
 *
 * DEUX COLLECTIONS : `results` (`saveResult`, à la fin de chaque partie
 * hébergée) et `quizzes` (`saveBackup`, la copie chiffrée de la bibliothèque).
 * Les tests de règles verrouillent les deux, dans les deux sens.
 *
 * PAS DE `writeBatch` : un lot Firestore plafonne à 500 écritures et échoue en
 * BLOC. Ici, une suppression refusée ne doit pas emporter les autres — mieux
 * vaut un document de moins effacé qu'une purge entièrement perdue.
 * `Promise.all` par collection suffit : le volume est celui d'un seul
 * utilisateur.
 *
 * CE QU'ON NE TOUCHE PAS, ET POURQUOI. Deux traces échappent à cette purge, et
 * l'écran « Mon compte » les annonce (`account.deleteLimit`) plutôt que de
 * promettre un effacement total.
 *
 *   1. LES PARTIES DES AUTRES. Le pseudo et le score d'un JOUEUR figurent dans
 *      le `results` de l'organisateur, dont il n'est pas le `hostUid`. Ouvrir
 *      la suppression à quiconque figure au classement, c'est laisser n'importe
 *      quel joueur effacer la partie — et le classement — de tous les autres.
 *      Les tests de règles figent le refus (« il n'efface PAS celles d'un autre
 *      host ») : c'est un arbitrage, pas un oubli.
 *
 *   2. LA BASE TEMPS RÉEL. Au salon, le nœud d'un joueur part à la
 *      déconnexion ; en jeu il reste, comme son score et son rang, le temps de
 *      la salle (`keepPlayerPresent` dans `api.ts`). La session entière
 *      disparaît avec `closeSession`. Une purge RTDB n'aurait aucune cible
 *      durable — sauf les sessions d'un host qui n'a jamais fermé sa salle, que
 *      les règles lui laissent supprimer lui-même.
 */
export async function deleteMyDocuments(uid: string): Promise<number> {
  const db = getFs();
  const owned = await Promise.all([
    getDocs(query(collection(db, 'results'), where('hostUid', '==', uid))),
    getDocs(query(collection(db, 'quizzes'), where('ownerUid', '==', uid))),
  ]);
  const refs = owned.flatMap(snap => snap.docs.map(d => d.ref));
  await Promise.all(refs.map(ref => deleteDoc(ref)));
  return refs.length;
}
