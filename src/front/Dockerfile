# syntax=docker/dockerfile:1
# Front « Deux chaleurs » : build statique (Vite) servi par nginx.
#
# Données :
#   /usr/share/nginx/html/data/       <- VOLUME (vraies mesures, monté par docker compose, lecture seule)
#   /usr/share/nginx/html/data-mock/  <- mock embarqué dans l'image (copie de public/data)
# Le front essaie /data/results.json puis, s'il est absent, /data-mock/results.json
# (bandeau « Données fictives — aucune mesure dans /data »). Rien n'est jamais
# écrit dans le volume. Voir docs/ARCHITECTURE.md § Docker.

# ---- build ------------------------------------------------------------------
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
RUN npm run build \
 && mv dist/data dist/data-mock \
 && mkdir dist/data \
 && find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.json' -o -name '*.svg' \) \
      -size +512c -exec gzip -9 -k -n {} +

# ---- serve ------------------------------------------------------------------
FROM nginx:1.29-alpine AS serve
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
