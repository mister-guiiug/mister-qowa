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
VITE_FIREBASE_STORAGE_BUCKET=          # vide : pas d'ajout d'image (voir §5)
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
base. Le code initialise App Check **avant** la base, dès que la clé est là (`src/firebase/app.ts`).

**En place depuis le 26/12/2026** : l'app web est enregistrée avec reCAPTCHA Enterprise (« Fraud
Defense » dans la console), par une clé à score limitée au domaine `mister-guiiug.github.io`. La clé de
site est dans la **variable** du dépôt `VITE_FIREBASE_APPCHECK_KEY` ; elle est publique, ce n'est pas un
secret. La politique de sécurité de la page s'ouvre d'elle-même à reCAPTCHA quand elle est posée, et
« Mon compte » annonce alors ce que Google reçoit. Sans facturation, Google offre 10 000 vérifications
par mois ; un joueur en consomme environ une par heure de jeu.

**Rien n'est encore bloqué.** Il reste, dans cet ordre :

1. Vérifier dans la console (App Check → API → Realtime Database) que les requêtes arrivent
   **vérifiées**. Bloquer avant cela couperait les joueurs dont l'app n'est pas encore à jour.
2. Seulement ensuite : **Appliquer** sur la Realtime Database, puis sur Firestore.
3. Facultatif : `VITE_REQUIRE_APPCHECK=true` au build de production. Un build sans clé refuse alors de
   démarrer, plutôt que de tourner sans protection (`src/firebase/env.ts`).

**Si reCAPTCHA est inaccessible** (bloqueur de publicité, réseau d'école), l'app joue sans jeton : tout de
suite s'il est refusé, après 5 s s'il ne répond pas (`src/firebase/appCheckProvider.ts` ; le SDK, seul,
attendrait 60 s). Une fois **Appliquer** activé, ces joueurs-là seront refusés : à peser à l'étape 2.

**Émulateurs et CI** : les émulateurs contournent App Check nativement, les tests de règles n'en ont donc
pas besoin. Pour un poste de développement branché sur le projet **cloud** une fois le blocage activé,
enregistrer un **jeton de débogage** dans la console App Check.

## 5. CI : publier les règles à chaque mise en ligne

Le job `rules` de `deploy.yml` publie les règles de la Realtime Database et de Firestore à chaque fusion.
**Aucune clé n'est stockée** : GitHub prouve son identité à Google par un jeton de quelques minutes
(_Workload Identity Federation_). Ce qui existe côté Google Cloud, projet `mister-qowa` :

- un rôle sur mesure, `publicationRegles`, limité aux droits que `firebase deploy` utilise :
  `firebaserules.releases.{create,get,list,update}`, `firebaserules.rulesets.{create,get,list,test}`,
  `firebasedatabase.instances.{get,list,update}`, `datastore.databases.{get,getMetadata}`,
  `serviceusage.services.{get,use}` et `firebase.projects.get` ;
- un compte de service, `publication-regles`, qui ne porte que ce rôle et n'a **aucune clé** ;
- un pool d'identités `github` et son fournisseur `mister-qowa`, qui n'acceptent que ce dépôt (par son
  identifiant numérique) et que la branche `main`.

`firebasedatabase.instances.update` permet aussi d'écrire dans la base : Google n'a pas de droit plus fin
pour les seules règles. C'est pourquoi l'accès est réservé à `main`, que protègent les contrôles obligatoires.

Les règles de Storage ne sont pas publiées : Firebase réserve Storage à l'offre payante, le projet n'a
donc pas de bucket, et la publication échouerait en bloc. Pour la même raison, l'éditeur ne propose pas
d'ajouter une image tant que `VITE_FIREBASE_STORAGE_BUCKET` est vide. Pour le rétablir : créer le bucket,
publier `storage.rules`, puis mettre son nom dans `.env.production`.

## 6. Jouer

- **Local sans cloud** : `VITE_USE_EMULATOR=1` + `npm run emulators` + `npm run dev`.
- **Cloud** : `npm run build` déployé sur Pages, règles déployées via `firebase deploy`.

Le quiz de démo est **bundlé** (`shared/seed.ts`) : aucune écriture Firestore n'est requise pour héberger
une première partie. Les quiz des utilisateurs vivent dans leur navigateur ;
la collection `quizzes` ne reçoit que leurs copies chiffrées (`src/lib/quizBackup.ts`).
