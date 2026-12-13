FROM node:24-slim AS mobile
WORKDIR /build/mobile
ENV CI=1 EXPO_NO_TELEMETRY=1
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci
COPY mobile/ ./
# The app bundles the DFDV fixture as its offline fallback.
COPY backend/fixtures/dfdv-report.json backend/fixtures/dfdv-benchmark.json /build/backend/fixtures/
COPY backend/src/report/types.ts backend/src/report/comparison.ts backend/src/report/market-types.ts /build/backend/src/report/
RUN npx expo export --platform web

FROM node:24-slim AS backend
WORKDIR /build/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/tsconfig.json backend/tsconfig.build.json ./
COPY backend/src/ ./src/
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production STATIC_DIR=/app/web
COPY --from=backend /build/backend/package.json ./
COPY --from=backend /build/backend/dist/ ./dist/
COPY backend/fixtures/dfdv-report.json ./fixtures/
COPY --from=mobile /build/mobile/dist/ ./web/
USER node
EXPOSE 8787
CMD ["node", "dist/server.js"]
