# Stage 1: Build React + MUI frontend
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/

RUN npm install --workspace=@garba/shared --workspace=@garba/web

COPY packages/shared packages/shared
COPY apps/web apps/web

RUN npm run build:shared && npm run build:web

# Stage 2: Serve static bundle via Nginx
FROM nginx:1.27-alpine AS runner
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
