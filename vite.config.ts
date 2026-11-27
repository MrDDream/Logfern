import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Politique de sécurité du contenu, ajoutée au build uniquement (le rechargement à chaud du
 * serveur de développement a besoin du réseau). `connect-src 'none'` interdit au navigateur
 * tout envoi de données depuis la page : la promesse « 100 % local » est vérifiable.
 * Les styles en ligne sont nécessaires aux attributs `style` de React.
 */
const CSP = [
  "default-src 'self'",
  "connect-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'logfern-csp',
    apply: 'build',
    transformIndexHtml: (html) => ({
      html,
      tags: [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
    }),
  };
}

/**
 * Service worker généré au build : met en cache les fichiers de l'application pour qu'elle
 * fonctionne hors ligne. Les sous-ensembles de polices non latins sont mis en cache à la demande.
 */
function serviceWorker(): Plugin {
  return {
    name: 'logfern-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !/\.woff2?$/.test(f) || /-latin-wght-normal/.test(f));
      const files = ['./', ...readdirSync('public').map((f) => './' + f), ...built.map((f) => './' + f)];
      const version = createHash('sha256').update(Object.keys(bundle).sort().join('|') + Date.now()).digest('hex').slice(0, 12);
      const source = `// Généré par vite.config.ts — ne pas modifier.
const CACHE = 'logfern-${version}';
const FILES = ${JSON.stringify(files)};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('logfern-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const store = (res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  };
  if (req.mode === 'navigate') {
    // Page : réseau d'abord pour obtenir la dernière version, cache si hors ligne
    e.respondWith(fetch(req).then(store).catch(() => caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || caches.match('./', { ignoreVary: true }))));
    return;
  }
  // Fichiers versionnés : cache d'abord. ignoreVary : certains serveurs ajoutent « Vary: Origin », et les
  // scripts chargés avec l'attribut crossorigin ne retrouveraient alors pas leur copie en cache.
  e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then(store)));
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Version affichée dans l'application : numéro du paquet et commit du build. */
function appVersion(): string {
  const v = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
  try { return 'v' + v + ' · ' + execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'v' + v; }
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  // Chemins relatifs : le build fonctionne aussi bien à la racine d'un domaine
  // que dans un sous-dossier (GitHub Pages : /Logfern/).
  base: './',
  plugins: [react(), csp(), serviceWorker()],
  build: {
    // Le polyfill de préchargement utilise fetch(), interdit par la CSP
    modulePreload: { polyfill: false },
  },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    // Les tests de bout en bout (e2e/) sont lancés par Playwright, pas par Vitest
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
