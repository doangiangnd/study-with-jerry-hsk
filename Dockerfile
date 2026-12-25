# Ảnh chạy toàn bộ ứng dụng: NestJS phục vụ cả API lẫn giao diện Next.js đã build tĩnh, trên cổng 3000.
#   docker compose --profile app up -d --build     (hoặc: make docker-up)
# Database: biến DATABASE_URL (PostgreSQL). Khởi động thì tự chạy prisma migrate deploy rồi nạp nội dung khóa học.

FROM node:22-alpine AS build
WORKDIR /app
# Cài thư viện trước để Docker giữ lại lớp này khi chỉ sửa code.
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include=dev --no-audit --no-fund
COPY . .
RUN npm run build

# Thư viện lúc chạy: chỉ của API (và shared), không kèm Next.js, Ant Design vì giao diện đã build tĩnh.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev -w @swj/api --no-audit --no-fund

FROM node:22-alpine
# openssl: Prisma migrate cần khi chạy trên Alpine.
RUN apk add --no-cache openssl
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=build --chown=node:node /app/apps/api/package.json /app/apps/api/prisma.config.ts ./apps/api/
COPY --from=build --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=node:node /app/apps/api/media ./apps/api/media
COPY --from=build --chown=node:node /app/apps/api/src ./apps/api/src
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/web/package.json ./apps/web/package.json
COPY --from=build --chown=node:node /app/apps/web/out ./apps/web/out
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
CMD ["npm", "start"]
