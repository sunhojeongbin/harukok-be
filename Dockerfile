# 하루콕 백엔드 운영 이미지. GitHub Actions(deploy.yml)에서 빌드해 GHCR 에 올린다.
# 시크릿·.env 는 이미지에 넣지 않는다. 서버 docker-compose 의 env_file 로 주입한다.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:24-alpine
# GHCR 패키지를 이 저장소에 연결
LABEL org.opencontainers.image.source=https://github.com/sunhojeongbin/harukok-be
ENV NODE_ENV=production
# 운영 포트. 서버 .env 의 PORT 로 덮어쓸 수 있다
ENV PORT=4000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# 배포 시 마이그레이션 실행용 (deploy.yml 이 별도 컨테이너로 db-migrate.cjs up 실행)
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node scripts/db-migrate.cjs scripts/env.cjs ./scripts/
COPY --chown=node:node scripts/lib/db-guard.cjs ./scripts/lib/
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
