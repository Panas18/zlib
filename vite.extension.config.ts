import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: path.resolve(import.meta.dirname, 'extension'),
  publicDir: path.resolve(import.meta.dirname, 'extension/public'),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist-extension'),
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(import.meta.dirname, 'extension/popup.html'),
    },
  },
});
