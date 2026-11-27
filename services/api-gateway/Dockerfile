FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build --workspace @mobiquenza/api-gateway
RUN npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/services/api-gateway/package.json ./services/api-gateway/package.json
COPY --from=build --chown=node:node /app/services/api-gateway/dist ./services/api-gateway/dist
WORKDIR /app/services/api-gateway
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]
