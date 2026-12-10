import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import katex from 'katex';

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

// Formules KaTeX pré-rendues au build : `import html from './f.tex?katex'`
// donne la chaîne HTML (affichage bloc). On n'embarque ni ne lance KaTeX dans
// le navigateur (≈ 260 kB de JS en moins) ; seule sa feuille de style reste.
// Les lignes commençant par % sont des commentaires ; un nombre calculé à
// l'exécution s'écrit \text{@@1} et se remplace dans la chaîne.
function katexPrerender(): Plugin {
  return {
    name: 'katex-prerender',
    enforce: 'pre',
    load(id) {
      const m = /^(.+\.tex)\?katex$/.exec(id);
      if (!m) return null;
      this.addWatchFile(m[1]);
      const tex = readFileSync(m[1], 'utf8')
        .split('\n')
        .filter((l) => !l.trimStart().startsWith('%'))
        .join(' ')
        .trim();
      const html = katex.renderToString(tex, {
        displayMode: true,
        throwOnError: true,
        output: 'html',
        trust: (ctx) => ctx.command === '\\htmlClass',
        strict: false,
      });
      return `export default ${JSON.stringify(html)};`;
    },
  };
}

export default defineConfig({
  plugins: [katexPrerender(), react(), devData()],
  server: { port: 5173, host: true },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // Dépendances stables dans leurs propres chunks : un déploiement qui ne
        // touche que l'app laisse React et motion en cache (immutable, nginx).
        // zod n'est volontairement dans aucun groupe : il reste chargé à la demande.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/, priority: 20 },
            { name: 'motion', test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  worker: { format: 'es' },
});
