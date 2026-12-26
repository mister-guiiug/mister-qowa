import { defineConfig, loadEnv, type PluginOption } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';
import { pwaSeoPlugin } from '@mister-guiiug/dev-pwa-config/vite-pwa-base';
import { cspPlugin } from '@mister-guiiug/dev-pwa-config/vite-csp';
import { versionPlugin } from '@mister-guiiug/dev-pwa-config/vite-version';
import {
  googleFontsCaching,
  NAVIGATE_FALLBACK_DENY_FILES,
  sentryChunkFileNames,
  sentryChunkGroups,
  sentryGlobIgnores,
  withoutSentryPreload,
} from '@mister-guiiug/dev-pwa-config/vite-pwa';

const analyze = process.env.ANALYZE === '1';

// Déployé sur GitHub Pages : https://mister-guiiug.github.io/mister-qowa/
export default defineConfig(({ command, mode }) => {
  // VITE_BASE_PATH d'abord : la CI Lighthouse du socle sert dist/ à la racine
  // (sinon NO_FCP, les assets partent chercher /mister-qowa/…).
  const base =
    process.env.VITE_BASE_PATH ?? (command === 'build' ? '/mister-qowa/' : '/');
  // App Check passe par reCAPTCHA Enterprise. Ses hôtes ne s'ouvrent qu'avec la
  // clé : sans elle, la politique reste fermée à Google.
  const recaptcha = Boolean(
    loadEnv(mode, process.cwd(), 'VITE_').VITE_FIREBASE_APPCHECK_KEY
  );
  return {
    base,
    resolve: {
      alias: {
        '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
      },
    },
    build: {
      sourcemap: true,
      chunkSizeWarningLimit: 900,
      // Le morceau Sentry hors des préchargements : socle (`vite-pwa`, 6.32.0).
      modulePreload: { resolveDependencies: withoutSentryPreload },
      rollupOptions: {
        output: {
          // React avant Sentry, sinon `@sentry/react` l'entraîne dans sentry.js,
          // hors du précache : socle (`vite-pwa`, 6.32.0).
          codeSplitting: { groups: sentryChunkGroups() },
          chunkFileNames: sentryChunkFileNames,
        },
      },
    },
    plugins: [
      // AVANT cspPlugin : il pose un script inline dans le <head>, que la
      // CSP doit hacher après coup ; et il écrit version.json au build.
      versionPlugin({ manifest: true }),
      react(),
      tailwindcss(),
      // Sitemap, robots, canonique, Open Graph — et deux <meta theme-color>
      // par schéma (relevé du 02/09/2026 : qowa n'avait rien de tout ça).
      pwaSeoPlugin({
        basePath: base,
        logoPath: '/icons/icon-512.png',
        themeColor: { light: '#7c3aed', dark: '#0f0a1e' },
      }),
      // CSP par hash (socle). connect-src : Firebase (Auth, Firestore, RTDB en
      // websocket, Functions) ; les polices Google viennent d'index.html.
      cspPlugin({
        dev: command === 'serve',
        // Ouvre les hôtes de PostHog — le nuage EUROPÉEN (ADR 0012). Sans
        // cette option, l'ingestion que `ConsentBanner` déclenche APRÈS
        // l'accord serait refusée par la politique — et l'échec ne se verrait
        // qu'en console, sur le site déployé, une fois le consentement donné.
        analytics: true,
        connectSrc: [
          "'self'",
          'https://*.googleapis.com',
          'https://*.firebaseio.com',
          'wss://*.firebaseio.com',
          'https://*.firebasedatabase.app',
          'wss://*.firebasedatabase.app',
          'https://*.cloudfunctions.net',
          'https://api.anthropic.com',
          ...(recaptcha ? ['https://www.google.com/recaptcha/'] : []),
        ],
        ...(recaptcha
          ? {
              scriptSrc: [
                'https://www.google.com/recaptcha/',
                'https://www.gstatic.com/recaptcha/',
              ],
              frameSrc: [
                'https://www.google.com/recaptcha/',
                'https://recaptcha.google.com/recaptcha/',
              ],
            }
          : {}),
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      }),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
        workbox: {
          // Un fichier (sitemap.xml, llms.txt…) va au réseau, pas à index.html.
          navigateFallbackDenylist: [NAVIGATE_FALLBACK_DENY_FILES],
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
          // Le morceau Sentry hors du précache : socle (`vite-pwa`, 6.32.0).
          globIgnores: sentryGlobIgnores(),
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // Images de question (Firebase Storage) : URL immuable par fichier.
              urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'qowa-media',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            ...googleFontsCaching(),
          ],
        },
        manifest: {
          id: '/mister-qowa/',
          name: 'Mister Qowa — Quiz en direct',
          short_name: 'Mister Qowa',
          description:
            'Crée et joue des quiz interactifs en temps réel. Rejoins une partie avec un code PIN, réponds vite, grimpe au classement.',
          theme_color: '#7c3aed',
          background_color: '#0f0a1e',
          display: 'standalone',
          orientation: 'portrait',
          scope: base,
          start_url: base,
          lang: 'fr',
          categories: ['education', 'games'],
          // Les deux captures de la fiche d'installation, prises par
          // `pwa-screenshots` du socle sur un build (06/09/2026) : sans elles,
          // Chrome propose une ligne et un bouton au lieu d'une fiche.
          screenshots: [
            {
              src: 'screenshots/narrow.png',
              sizes: '540x1170',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'L’application, sur téléphone',
            },
            {
              src: 'screenshots/wide.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'L’application, sur ordinateur',
            },
          ],
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-maskable.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
      }),
      ...(analyze
        ? [
            visualizer({
              filename: 'dist/stats.html',
              gzipSize: true,
              brotliSize: true,
            }) as PluginOption,
          ]
        : []),
    ],
  };
});
