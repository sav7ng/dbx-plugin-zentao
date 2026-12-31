import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.resolve(configDir, '../manifest.json'), 'utf8'));

// DBX sandbox serves plugin assets under dbx-plugin://localhost/<id>/...,
// so Vite MUST use relative base "./".
export default defineConfig({
  base: './',
  define: {
    __PLUGIN_VERSION__: JSON.stringify(manifest.version || '0.1.10'),
    __PLUGIN_SOURCE__: JSON.stringify(manifest.source || 'https://github.com/sav7ng/dbx-plugin-zentao'),
  },
  plugins: [
    react(),
    {
      name: 'dbx-ui-build-marker',
      closeBundle() {
        if (process.argv.includes('--watch')) {
          console.log('DBX_UI_BUILD_SUCCESS');
        }
      },
    },
  ],
  build: {
    outDir: '../ui',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
});
