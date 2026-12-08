#!/usr/bin/env bash
set -euo pipefail

echo "=================================================="
echo " Temple Garba Festival Booking System - Installer"
echo "=================================================="

# 1. Ensure .env exists without overwriting user customizations
if [ ! -f .env ]; then
  echo "[1/4] Creating .env from .env.example..."
  cp .env.example .env
else
  echo "[1/4] Existing .env found; keeping it."
fi

# 2. Check Node.js availability
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>=20) is required for local builds."
  exit 1
fi

echo "[2/4] Installing workspace dependencies..."
npm install

echo "[3/4] Building @garba/shared, @garba/api, and @garba/web..."
npm run build

echo "[4/4] Running @garba/shared unit tests..."
npm run test:shared

echo ""
echo "Build & tests succeeded!"
if command -v docker >/dev/null 2>&1 && command -v docker-compose >/dev/null 2>&1; then
  echo "To start the full containerized stack (PostgreSQL + NestJS API + React MUI Web):"
  echo "  docker-compose up --build -d"
  echo "Then open:"
  echo "  Web App:      http://localhost:8080"
  echo "  Swagger Docs: http://localhost:3001/api/docs"
else
  echo "To run locally (requires PostgreSQL running on localhost:5432):"
  echo "  npm run dev:api   (in terminal 1)"
  echo "  npm run dev:web   (in terminal 2)"
fi
