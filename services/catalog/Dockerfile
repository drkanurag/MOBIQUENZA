FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build --workspace @mobiquenza/contracts
RUN npm run build --workspace @mobiquenza/catalog
RUN npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build --chown=node:node /app/services/catalog/package.json ./services/catalog/package.json
COPY --from=build --chown=node:node /app/services/catalog/dist ./services/catalog/dist
COPY --from=build --chown=node:node /app/services/catalog/data ./services/catalog/data
WORKDIR /app/services/catalog
USER node
EXPOSE 4001
CMD ["node", "dist/index.js"]
