# CineVerso — imagen única: backend Express + frontend compilado (servido por el backend)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build -w web

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
COPY --from=build /app /app
RUN npm prune --omit=dev --no-audit --no-fund || true
EXPOSE 8787
VOLUME ["/app/server/data"]
CMD ["node", "--disable-warning=ExperimentalWarning", "server/src/index.js"]
