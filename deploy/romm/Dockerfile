FROM node:26.13.1-alpine AS frontend-build
WORKDIR /build/frontend

COPY romm/frontend/package.json romm/frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund --no-update-notifier

COPY romm/frontend/ ./
RUN npm run build

FROM rommapp/romm:5.5.2 AS kid-math-romm
COPY --from=frontend-build /build/frontend/dist/ /var/www/html/
LABEL org.opencontainers.image.title="Kid Math RomM"
LABEL org.opencontainers.image.source="https://github.com/tammech2103-star/kid-math"
