FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build --workspace @mobiquenza/offers
RUN npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/services/offers/package.json ./services/offers/package.json
COPY --from=build --chown=node:node /app/services/offers/dist ./services/offers/dist
WORKDIR /app/services/offers
USER node
EXPOSE 4003
CMD ["node", "dist/index.js"]
