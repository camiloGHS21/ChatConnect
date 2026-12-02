# Imagen de la API de ChatConnect (NestJS + Fastify).
# Contexto de compilación: la carpeta backend-chat-connect (Manual Técnico, cap. 11.2).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# Los .sql de src/**/seeds se copian a dist como assets de Nest; la copia explícita
# garantiza que existan aunque el build no los incluya.
RUN npm run build \
 && mkdir -p dist/producto/seeds \
 && cp src/producto/seeds/*.sql dist/producto/seeds/

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/database/seeds ./src/database/seeds
EXPOSE 3000
USER node
CMD ["node", "dist/main.js"]
