import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import { VitePWA } from 'vite-plugin-pwa'
import { BRAND } from './src/shared/brand.ts'

export default defineConfig({
  plugins: [
    { name: 'brand', transformIndexHtml: (html) => html.replaceAll('%BRAND%', BRAND) },
    react(),
    tailwindcss(),
    // Runs the Hono Worker inside the Vite dev server, so `npm run dev` serves the
    // client and the API from one origin with the real Workers runtime (workerd) -
    // no separate `wrangler dev` process, and bindings behave as they do in production.
    //
    // Workers AI has no local simulator, so its binding is always remote, and a remote
    // binding needs a Cloudflare login before the dev server will start. Leaving remote
    // bindings off by default keeps `npm run dev` working offline in demo mode. To reach
    // the real model (the photo test does): `npx wrangler login`, then start with
    // AI_REMOTE=1. D1 and R2 stay local either way; neither is marked remote.
    //
    // The browser tests set STATE_DIR so they never touch the data in .wrangler/state.
    cloudflare({
      remoteBindings: process.env.AI_REMOTE === '1',
      persistState: process.env.STATE_DIR ? { path: process.env.STATE_DIR } : true,
    }),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: BRAND,
        short_name: 'Quote',
        description: 'Photo and description to a professional painting quote in under a minute.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        // Free to turn: a tablet on a kitchen counter is usually on its side.
        orientation: 'any',
        start_url: '/quotes',
        // The id was "/" while that was the start page. Keeping it means an installed app is
        // updated rather than treated as a different one.
        id: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The lettering is part of the app shell: cached once, then it costs no signal.
        globPatterns: ['**/*.{js,css,html,svg}', 'assets/archivo-latin-wdth-*.woff2'],
        // The website's 3D room is half a megabyte that a painter's phone has no use for.
        globIgnores: ['assets/room-*.js'],
        // Never cache the API. A stale quote total is worse than an offline error. Sign-in
        // links belong to the Worker too: answering one from the cache would sign nobody in.
        navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
      },
    }),
  ],
  server: {
    // Vite does not read PORT on its own, unlike `next dev`. Without this, a harness
    // that assigns a port through the environment would be told one number while Vite
    // quietly bound its default 5173, and the preview would point at nothing.
    port: Number(process.env.PORT) || 5173,
    // When a port was assigned, bind exactly it or fail. Drifting to the next free port
    // is worse than a clear error, because the caller is left polling the wrong one.
    strictPort: Boolean(process.env.PORT),
  },
  // No build.outDir override here. The Cloudflare plugin owns the output layout and
  // emits client assets to dist/client and the worker to dist/<worker-name>, which is
  // exactly what wrangler.jsonc's assets.directory points at. Setting outDir ourselves
  // nests both one level deeper and silently breaks asset serving in production.
})
