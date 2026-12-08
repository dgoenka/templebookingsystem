# Stage 1: Build React + MUI Staff Portal
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/admin/package.json apps/admin/

RUN npm install --workspace=@garba/shared --workspace=@garba/admin

COPY packages/shared packages/shared
COPY apps/admin apps/admin

RUN npm run build:shared && npm run build:admin

# Stage 2: Serve static bundle via Nginx
FROM nginx:1.27-alpine AS runner
COPY apps/admin/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/admin/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
