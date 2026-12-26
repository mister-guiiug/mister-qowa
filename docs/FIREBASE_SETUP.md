# Setup Firebase — mister-qowa

Le frontend se déploie sur **GitHub Pages** ; le **backend** (Realtime Database + Firestore + Auth) vit dans
un projet **Firebase**. Ce guide part de zéro jusqu'au jeu live.

> Plan requis : **Spark** (gratuit). Il n'y a plus de Cloud Functions depuis le passage en mode
> host-autoritaire : c'est le host qui calcule les scores, et les Security Rules qui l'encadrent. La variante
> à Functions autoritaires (plan Blaze) reste décrite dans [`07-backend.md`](07-backend.md), comme chemin de
> montée en charge.

## 1. Créer le projet

1. [console.firebase.google.com](https://console.firebase.google.com) → **Ajouter un projet** (ex. `mister-qowa`).
2. Activer les services :
   - **Realtime Database** → Créer (région _europe-west1_), démarrer en mode verrouillé (on pousse nos rules).
   - **Firestore** → Créer (même région), mode production.
   - **Authentication** → activer **Anonyme** et **Google**.
   - **Storage** (optionnel MVP, requis V1 pour les médias).

## 2. Config web → `.env.local`

Console → ⚙️ Paramètres du projet → _Vos applications_ → **Web** → enregistrer une app → copier la config.

```bash
cp .env.example .env.local
```

Remplir `.env.local` :

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=mister-qowa.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=mister-qowa
VITE_FIREBASE_DATABASE_URL=https://mister-qowa-default-rtdb.europe-west1.firebasedatabase.app
VITE_FIREBASE_STORAGE_BUCKET=mister-qowa.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_USE_EMULATOR=0
```

## 3. CLI Firebase + déploiement des règles

```bash
npm i -g firebase-tools
firebase login

# Déployer les règles de sécurité (Realtime Database + Firestore)
firebase deploy --only database,firestore
```

Le dépôt porte déjà `.firebaserc` pour le projet `mister-qowa` ; pour un autre projet, partir de
`.firebaserc.example`. Les règles se testent sur émulateurs avec `npm run test:rules`, que la CI joue
(`.github/workflows/rules.yml`).

## 4. App Check (anti-abus — D7/D8)

La config web est publique par nature : sans App Check, n'importe quel script qui la connaît parle à la
base. Le code est prêt (`src/firebase/app.ts` initialise App Check **avant** la base, dès que la clé est
là). En production, sans clé, l'app tourne quand même, mais elle écrit une erreur dans la console du
navigateur. Il reste des gestes de console, dans cet ordre :

1. Console → **App Check** → enregistrer l'app web avec **reCAPTCHA Enterprise** → copier la **clé de
   site**. Elle est publique : ce n'est pas un secret.
2. La poser en **variable** du dépôt `VITE_FIREBASE_APPCHECK_KEY`, que `deploy.yml` passe au build, puis
   relancer **Deploy**. La politique de sécurité de la page s'ouvre alors d'elle-même à reCAPTCHA.
3. Vérifier dans la console (App Check → métriques de la Realtime Database) que les requêtes arrivent
   **vérifiées**. Activer l'enforcement avant cela couperait les clients qui n'envoient pas encore de jeton.
4. Seulement ensuite : **Enforce** sur la Realtime Database (et sur Firestore).
5. Facultatif, mais c'est ce qui ferme la porte : `VITE_REQUIRE_APPCHECK=true` au build de production. Un
   build sans clé refuse alors de démarrer, plutôt que de tourner sans protection
   (`src/firebase/env.ts`).

**Émulateurs et CI** : les émulateurs contournent App Check nativement, les tests de règles n'en ont donc
pas besoin. Pour un poste de développement branché sur le projet **cloud** une fois l'enforcement activé,
enregistrer un **jeton de débogage** dans la console App Check.

## 5. CI : publier les règles à chaque mise en ligne (optionnel)

`deploy.yml` sait le faire, mais il est **éteint** tant que la variable `FIREBASE_RULES_PROJECT` manque.
Sans cela, les règles se publient à la main, et la production peut garder d'anciennes règles sans que rien
ne le dise.

1. Console Google Cloud → IAM → **Comptes de service** : en créer un pour cet usage, avec les rôles
   _Firebase Rules Admin_, _Firebase Realtime Database Admin_ et _Service Usage Consumer_. Si la
   publication est refusée, l'erreur nomme le droit manquant.
2. Créer une clé JSON pour ce compte, et la coller dans le secret du dépôt
   **`FIREBASE_SERVICE_ACCOUNT_KEY`** (Settings → Secrets and variables → Actions). Effacer le fichier
   ensuite : il donne accès au projet.
3. **En dernier**, créer la variable du dépôt `FIREBASE_RULES_PROJECT` = `mister-qowa`. Posée avant la clé,
   elle ferait échouer la mise en ligne.
4. Relancer le workflow **Deploy** et lire le job `deploy-firebase`.

Sont publiées les règles de la Realtime Database et de Firestore. Celles de Storage restent manuelles : la
publication échouerait en bloc si le projet n'a pas de bucket.

## 6. Jouer

- **Local sans cloud** : `VITE_USE_EMULATOR=1` + `npm run emulators` + `npm run dev`.
- **Cloud** : `npm run build` déployé sur Pages, règles déployées via `firebase deploy`.

Le quiz de démo est **bundlé** (`shared/seed.ts`) : aucune écriture Firestore n'est requise pour héberger
une première partie. Les quiz des utilisateurs vivent dans leur navigateur ;
la collection `quizzes` ne reçoit que leurs copies chiffrées (`src/lib/quizBackup.ts`).
