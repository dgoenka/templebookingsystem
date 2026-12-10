# Stage 1: Build shared library and NestJS API
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN npm install --workspace=@garba/shared --workspace=@garba/api

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npm run build:shared && npm run build:api

# Stage 2: Production runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN npm install --omit=dev --workspace=@garba/shared --workspace=@garba/api

COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/apps/api/dist apps/api/dist

RUN mkdir -p /app/storage && chown -R node:node /app

USER node

EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
