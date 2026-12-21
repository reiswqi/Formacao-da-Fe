# Image de production : Node 22 seul (aucune dépendance d’exécution). Les PDF sont pré-générés
# dans storage/pdf (npm run pdf) et copiés tels quels.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY config ./config
COPY content ./content
COPY lib ./lib
COPY migrations ./migrations
COPY public ./public
COPY scripts ./scripts
COPY server ./server
COPY views ./views
COPY storage/pdf ./storage/pdf
COPY docker-start.sh ./
EXPOSE 3000
CMD ["sh", "docker-start.sh"]
