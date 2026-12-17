FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS build
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmjs.org/
COPY package.json package-lock.json ./
RUN npm ci --registry="$NPM_REGISTRY"
COPY index.html tsconfig.json tsconfig.server.json vite.config.ts ./
COPY src ./src
RUN npm run build

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS runtime
ENV NODE_ENV=production
ENV HOST=0.0.0.0
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmjs.org/
# The base image is pinned by digest and rebuilt upstream only now and then, so Alpine can publish a fix (openssl, busybox)
# before it does. The image scan blocks a fixable HIGH finding, so the runtime stage takes the fixes itself.
RUN apk upgrade --no-cache
COPY package.json package-lock.json ./
# The runtime starts node directly, so the npm CLI (and the dependencies bundled inside it) is removed from the image,
# together with npm's cache and debug logs (they record the signed download URLs of the package feed).
RUN npm ci --omit=dev --registry="$NPM_REGISTRY" && npm cache clean --force \
    && rm -rf /root/.npm /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/data && chown node:node /app/data
ENV SESSION_DATA_DIR=/app/data/sessions
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/server/server/index.js"]
