import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { prepareEntryHtml } from './scripts/entry-html.ts';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const usePagesBase =
    process.env.OWBD_PAGES_BASE === 'false'
      ? false
      : process.env.GITHUB_ACTIONS === 'true' || process.env.OWBD_PAGES_BASE === 'true';
  return {
    base: usePagesBase ? '/One-World.BD-Admin/' : '/',
    plugins: [
      {
        name: 'owbd-vite-entry',
        transformIndexHtml: { order: 'pre', handler: prepareEntryHtml },
      },
      react(),
      tailwindcss(),
      // Exclude synthetic development login credentials from production bundles.
      {
        name: 'exclude-dev-login-profiles-in-prod',
        apply: 'build',
        load(id: string): string | null {
          if (id.replace(/\\/g, '/').endsWith('/src/features/authentication/devLoginProfiles.ts')) {
            return 'export const DEV_STAFF_SYNTHETIC_PASSWORDS = {}; export function getDevLoginProfileOptions() { return []; }\n';
          }
          return null;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom', '@emotion/react', '@emotion/styled'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      // The source HTML intentionally has no module entry; scan actual source before serving lazy routes.
      entries: ['src/main.tsx', 'src/features/**/*.tsx'],
      include: [
        'react',
        'react-dom',
        '@emotion/react',
        '@emotion/styled',
        '@mui/material',
        '@mui/icons-material',
        '@mui/material/RadioGroup',
        '@mui/material/Radio',
        '@mui/material/Autocomplete',
        '@mui/material/Select',
        '@mui/material/TextField',
        '@mui/material/Grid',
        '@mui/material/Stack',
      ],
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
