FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build --workspace @mobiquenza/identity
RUN npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/services/identity/package.json ./services/identity/package.json
COPY --from=build --chown=node:node /app/services/identity/dist ./services/identity/dist
WORKDIR /app/services/identity
USER node
EXPOSE 4002
CMD ["node", "dist/index.js"]
