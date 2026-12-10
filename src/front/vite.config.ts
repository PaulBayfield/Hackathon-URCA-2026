import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Les données ne sont PAS importées dans le bundle : elles sont lues à
// l'exécution sous /data/ (volume nginx) avec repli sur /data-mock/.
// En dev, public/data (le mock) est servi tel quel sous /data/.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: true },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
  worker: { format: 'es' },
});
