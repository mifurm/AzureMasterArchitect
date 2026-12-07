FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json tsconfig.server.json vite.config.ts ./
COPY src ./src
RUN npm run build

FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS runtime
ENV NODE_ENV=production
ENV HOST=0.0.0.0
WORKDIR /app
# The base image is pinned by digest and rebuilt upstream only now and then, so Alpine can publish a fix (openssl, busybox)
# before it does. The image scan blocks a fixable HIGH finding, so the runtime stage takes the fixes itself.
RUN apk upgrade --no-cache
COPY package.json package-lock.json ./
# The runtime starts node directly, so the npm CLI (and the dependencies bundled inside it) is removed from the image,
# together with npm's cache and debug logs (they record the signed download URLs of the package feed).
RUN npm ci --omit=dev && npm cache clean --force \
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
