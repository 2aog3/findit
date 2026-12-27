# FindIt: Node LTS, production packages only, runs as the unprivileged "node" user.
FROM node:26-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# no dev tools (Jest, Playwright, nodemon) in the image
RUN npm ci --omit=dev

FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY database ./database
# photos are written here; docker-compose.yml keeps this folder in a volume
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3000
# /healthz answers 200 when the app is up and the database is reachable
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "src/server.js"]
