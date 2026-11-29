FROM node:22.19.0-slim

WORKDIR /app
RUN chown 1000:1000 /app
COPY --chown=1000:1000 package.json package-lock.json ./
USER 1000
RUN npm ci --omit=dev
COPY --chown=1000:1000 . .

CMD ["node", "index.js"]