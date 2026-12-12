FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build --workspace @mobiquenza/news
RUN npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/services/news/package.json ./services/news/package.json
COPY --from=build --chown=node:node /app/services/news/dist ./services/news/dist
WORKDIR /app/services/news
USER node
EXPOSE 4004
CMD ["node", "dist/index.js"]
