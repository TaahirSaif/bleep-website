# The site, gateway, explorer API and indexers. One image, and the command decides what it runs.
#   docker build -f deploy/Dockerfile -t bleep-website .
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p gateway/data && chown -R node:node gateway/data
USER node
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "gateway/server.mjs"]
