# syntax=docker/dockerfile:1
# Serialization Console (Vite + React), served by nginx.
# nginx serves the SPA and reverse-proxies /api and /ws to the backend, so the
# browser talks to a single origin (same model as the Vite dev proxy).

# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json postcss.config.cjs tailwind.config.cjs ./
COPY public ./public
COPY src ./src
ARG VITE_TENANT_ID=tenant-001
ARG VITE_GIT_COMMIT=docker
ENV VITE_TENANT_ID=$VITE_TENANT_ID \
    VITE_GIT_COMMIT=$VITE_GIT_COMMIT \
    VITE_USE_MSW=false
RUN VITE_BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)" npm run build

# ---------- runtime ----------
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
# Upstream backend address, substituted into the template at container start.
ENV BACKEND_UPSTREAM=backend:3000
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --retries=5 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
