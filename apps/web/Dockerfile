# Build konteks = root repo (docker-compose.prod.yml).
FROM node:22-bookworm-slim AS build
RUN npm install -g pnpm@9.15.0
WORKDIR /src
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY apps/web apps/web
COPY packages/openapi packages/openapi
RUN pnpm --filter web build

FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/apps/web/dist /usr/share/nginx/html
EXPOSE 80
