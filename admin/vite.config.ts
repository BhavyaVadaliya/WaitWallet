import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // The admin app shares the mobile app's generated database types
      // so the two cannot drift apart silently.
      '@shared': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    fs: {
      // Required because @shared resolves above the Vite root.
      allow: ['..'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
