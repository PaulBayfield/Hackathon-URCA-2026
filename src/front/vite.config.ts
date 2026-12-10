import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Les données ne sont PAS importées dans le bundle : elles sont lues à
// l'exécution sous /data/ (volume nginx) avec repli sur /data-mock/.
// En dev, on reproduit ce comportement : /data/<f> vient de results/ (racine
// du dépôt, écrit par src/algos/export_front.py) si le fichier y existe, sinon
// de public/data (le mock) ; /data-mock/<f> vient toujours de public/data.
const RESULTS = fileURLToPath(new URL('../../results/', import.meta.url));
const MOCK = fileURLToPath(new URL('./public/data/', import.meta.url));

function devData(): Plugin {
  return {
    name: 'dev-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/(data|data-mock)\/([\w.-]+\.json)(\?.*)?$/.exec(req.url ?? '');
        if (!m) return next();
        const [, base, file] = m;
        const dir = base === 'data' && existsSync(RESULTS + 'results.json') ? RESULTS : MOCK;
        if (!existsSync(dir + file)) {
          res.statusCode = 404;
          return res.end();
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(readFileSync(dir + file));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devData()],
  server: { port: 5173, host: true },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
  worker: { format: 'es' },
});
