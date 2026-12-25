import { defineConfig, devices } from '@playwright/test';
import {
  basePlaywrightOptions,
  pwaReporters,
} from '@mister-guiiug/dev-pwa-config/playwright-base';

/**
 * UNE VRAIE PARTIE, hôte + joueurs, contre les émulateurs Firebase :
 *   npm run test:partie   (firebase emulators:exec --only auth,database,firestore …)
 *
 * Config SÉPARÉE de `playwright.config.ts` : les e2e de `e2e/` tournent sans
 * backend, dans un job du socle qui n'a ni Java ni émulateur. C'est ce trou qui
 * a laissé passer, tests au vert, un « Permission denied » à l'entrée en partie,
 * des joueurs effacés par une coupure réseau et des pauses comptées au score.
 */
const PORT = 5174;
const PROJECT = 'demo-mister-qowa'; // préfixe `demo-` : jamais le projet réel

export default defineConfig({
  ...basePlaywrightOptions,
  testDir: './e2e-partie',
  reporter: pwaReporters() as never,
  // Chaque test ouvre deux ou trois navigateurs et sa propre salle.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: {
    ...basePlaywrightOptions.use!,
    ...devices['Pixel 5'],
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    // La CSP n'ouvre que les hôtes Firebase de production, pas 127.0.0.1.
    bypassCSP: true,
  },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_USE_EMULATOR: '1',
      VITE_FIREBASE_API_KEY: 'factice',
      VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
      VITE_FIREBASE_PROJECT_ID: PROJECT,
      // L'espace de noms par défaut du projet : le seul où l'émulateur charge
      // `database.rules.json`. Un autre nom jouerait la partie SANS règles.
      VITE_FIREBASE_DATABASE_URL: `https://${PROJECT}-default-rtdb.firebaseio.com`,
      VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`,
      VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
      VITE_FIREBASE_APP_ID: '1:000000000000:web:0000000000000000000000',
    },
  },
});
