#!/usr/bin/env bash
set -euo pipefail

echo "==> Temple Garba Booking System — installer"
echo "==> Generating strong random secrets into .env (never commit .env)"
cp -n .env.example .env

JWT_SECRET="$(openssl rand -hex 32)"
PG_PASSWORD="$(openssl rand -hex 20)"
ADMIN_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=\n')"
VOLUNTEER_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=\n')"
SENIOR_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=\n')"

# Portable in-place edits (works with both GNU and BSD sed)
set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*|${key}=${value}|" .env
  else
    echo "${key}=${value}" >> .env
  fi
  rm -f .env.bak
}

set_env POSTGRES_PASSWORD "$PG_PASSWORD"
set_env AUTH_JWT_SECRET "$JWT_SECRET"
set_env SEED_ADMIN_PASSWORD "$ADMIN_PASSWORD"
set_env SEED_VOLUNTEER_PASSWORD "$VOLUNTEER_PASSWORD"
set_env SEED_SENIOR_VOLUNTEER_PASSWORD "$SENIOR_PASSWORD"
# First-boot provisioning (admin/volunteer accounts) is explicit in production.
set_env SEED_ENABLED "true"

echo "==> .env created with generated secrets."
echo "    SEED_ADMIN_EMAIL=admin@templeevents.local"
echo "    SEED_ADMIN_PASSWORD=${ADMIN_PASSWORD}"
echo "    (store this somewhere safe, then set SEED_ENABLED=false and rotate)"
echo
echo "==> Building and starting containers..."
docker compose up -d --build

echo
echo "==> Done."
echo "    Web:   http://localhost:8080"
echo "    Admin: http://localhost:8081 (admin@templeevents.local / password above)"
echo "    API:   http://localhost:3001/api/health"
