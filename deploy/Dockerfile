# The site, gateway, explorer API and indexers. One image, and the command decides what it runs.
#   docker build -f deploy/Dockerfile -t bleep-website .
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
# Lets the indexers check the certificate of an Amazon RDS database.
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /etc/ssl/rds.pem
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/rds.pem
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p gateway/data && chown -R node:node gateway/data
USER node
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "gateway/server.mjs"]
