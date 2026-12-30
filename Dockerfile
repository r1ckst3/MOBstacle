# Client: TypeScript nach JavaScript (esbuild ist nur hier noetig, nicht im fertigen Image).
FROM node:26-alpine AS client
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY scripts/build-client.mts scripts/
COPY client/js client/js
COPY client/sprites client/sprites
COPY shared/js shared/js
COPY server/admin/public server/admin/public
COPY server/setup/public server/setup/public
RUN node scripts/build-client.mts --minify

FROM node:26-alpine
RUN apk upgrade --no-cache
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
COPY --from=client /app/client/js client/js
COPY --from=client /app/client/sprites-all.json client/
COPY --from=client /app/shared/js shared/js
COPY --from=client /app/server/admin/public server/admin/public
COPY --from=client /app/server/setup/public server/setup/public
RUN mkdir /data tools/map/original && chown -R node:node /data tools/map/original client/maps server/maps
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8000 BROWSERQUEST_CONFIG_DIR=/data/config BQ_DAILY_FILE=/data/state.json
USER node
CMD ["sh", "-c", "node tools/map/apply.js && exec node app.js"]
