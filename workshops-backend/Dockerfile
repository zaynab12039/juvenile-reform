# Renova API (Node.js + Express). Runs the database migrations, then the server.
FROM node:22-alpine

ENV NODE_ENV=production \
    TZ=Africa/Tunis
RUN apk add --no-cache tzdata

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Never run as root inside the container.
USER node
EXPOSE 5000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:5000/api/health > /dev/null || exit 1

CMD ["sh", "-c", "node db/migrate.js && node server.js"]
