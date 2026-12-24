import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const mapsApiKey =
    env.VITE_GOOGLE_MAPS_API_KEY ||
    env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';

  const disableClientWsWhenHmrOff = {
    name: 'washbizhub-disable-client-ws-when-hmr-off',
    apply: 'serve' as const,
    enforce: 'post' as const,
    transform(code: string, id: string) {
      if (id.includes('vite/dist/client/client.mjs')) {
        return code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled: WebSocket transport suppressed */'
        );
      }
      return null;
    },
  };

  return {
    plugins: [
      react(),
      disableClientWsWhenHmrOff,
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // Manifest install icons are fetched by the browser on demand, not precached.
        includeManifestIcons: false,
        // Only the icons the installed shell needs immediately; the 512px install
        // icons are fetched by the browser from the manifest on demand.
        includeAssets: ['apple-touch-icon.png', 'pwa-192x192.png'],
        manifest: {
          id: '/',
          name: 'WashBizHub — Laundromat Underwriting & Field Intelligence',
          short_name: 'WashBizHub',
          description:
            'Grade any U.S. laundromat with CLEANBI™, calculate SBA 7(a) DSCR, scan commercial washers, and underwrite deals from the field.',
          theme_color: '#0A1628',
          background_color: '#07101F',
          display: 'standalone',
          orientation: 'any',
          scope: '/',
          start_url: '/',
          categories: ['business', 'finance', 'productivity'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
          // Precache only the app shell plus the offline field tools (scanner, fault
          // codes, calculators). Every other route chunk is runtime-cached below after
          // its first online visit, so a first mobile visit no longer downloads the
          // whole app (~6.1 MB of JS) before the user has seen a single page.
          globPatterns: [
            'index.html',
            'assets/index-*.js',
            'assets/index-*.css',
            'assets/vendor-react-*.js',
            'assets/vendor-firebase-*.js',
            'assets/vendor-icons-*.js',
            'assets/PublicHomepageView-*.js',
            'assets/GoogleMapsProvider-*.js',
            'assets/vendor-maps-*.js',
            'assets/Header-*.js',
            'assets/GlobalPublicFooter-*.js',
            'assets/DirectAnswerBox-*.js',
            'assets/MachineScannerPage-*.js',
            'assets/FaultCodesHubPage-*.js',
            'assets/CalculatorsView-*.js',
            'assets/UtilityBillScannerPage-*.js',
            'assets/UtilityBillVerifierWidget-*.js',
            'assets/EquipmentComparePage-*.js',
            'assets/BuildoutCalculatorPage-*.js',
            'assets/PrecisionSlider-*.js',
            'assets/NotFoundView-*.js',
            'assets/*.woff2',
            'pwa-192x192.png',
            'apple-touch-icon.png',
          ],
          // On-click export libraries and the admin-only broker workspace load when needed, not up front
          globIgnores: [
            '**/assets/aistudio/**',
            '**/*.map',
            '**/assets/bovSpreadsheetExport-*.js',
            '**/assets/BrokerWorkspaceApp-*.js',
          ],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/sitemap\.xml$/,
            /^\/sitemaps\//,
            /^\/robots\.txt$/,
            /^\/rss\.xml$/,
            /^\/llms.*\.txt$/,
            /^\/indexnow-key\.txt$/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'script',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'wbh-lazy-scripts',
                expiration: { maxEntries: 160, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'image',
              handler: 'CacheFirst',
              options: {
                cacheName: 'wbh-images',
                expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/machine-scanner') ||
                url.pathname.startsWith('/error-codes') ||
                url.pathname.startsWith('/equipment/compare') ||
                url.pathname.startsWith('/laundromat-valuation-calculator') ||
                url.pathname.startsWith('/laundromat-buildout-calculator'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'washbizhub-field-tools',
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 7 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'scheduler'],
    },
    optimizeDeps: {
      entries: [
        'index.html',
        'src/main.tsx',
        'src/App.tsx',
        'src/components/**/*.{ts,tsx}',
        'src/pages/**/*.{ts,tsx}',
      ],
      holdUntilCrawlEnd: true,
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        '@vis.gl/react-google-maps',
        '@googlemaps/markerclusterer',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/analytics',
        'lucide-react',
        'recharts',
        'workbox-window',
        'zod',
      ],
    },
    define: {
      'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify(mapsApiKey),
    },
    build: {
      sourcemap: false,
      minify: 'esbuild',
      // Baseline-widely-available browsers all support modulepreload natively.
      modulePreload: { polyfill: false },
      reportCompressedSize: false,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              id.includes('/node_modules/firebase/firestore') ||
              id.includes('/node_modules/@firebase/firestore') ||
              id.includes('/node_modules/@firebase/webchannel-wrapper')
            ) {
              return 'vendor-firebase-firestore';
            }
            if (
              id.includes('/node_modules/firebase/auth') ||
              id.includes('/node_modules/@firebase/auth')
            ) {
              return 'vendor-firebase-auth';
            }
            if (
              id.includes('/node_modules/firebase/analytics') ||
              id.includes('/node_modules/@firebase/analytics') ||
              id.includes('/node_modules/@firebase/installations')
            ) {
              return 'vendor-firebase-analytics';
            }
            if (
              id.includes('/node_modules/@firebase/') ||
              id.includes('/node_modules/firebase/')
            ) {
              return 'vendor-firebase-core';
            }
            if (id.includes('/node_modules/recharts') || id.includes('/node_modules/d3-')) {
              return 'vendor-charts';
            }
            if (
              id.includes('/node_modules/@vis.gl/react-google-maps') ||
              id.includes('/node_modules/@googlemaps/')
            ) {
              return 'vendor-maps';
            }
            if (id.includes('/node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      allowedHosts: true,
      hmr: false,
      ws: false,
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
    },
  };
});
