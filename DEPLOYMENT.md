# Hosting for free

The whole stack (Postgres + API + web + admin) runs from the existing
`docker-compose.yml`. Two free routes:

## Option A (recommended): one free VM runs everything — Oracle Cloud Always Free

1. Create an account at oracle.com/cloud/free and provision an **Ampere A1**
   instance (ARM, Always Free: 4 OCPU / 24 GB). Pick a region with capacity;
   if A1 is unavailable, a small x86_64 Always Free VM also works.
2. SSH in, install Docker:
   `curl -fsSL https://get.docker.com | sh && sudo systemctl enable --now docker`
3. Clone this repo, then run the installer (generates real secrets into `.env`):
   `./install.sh`
4. First boot only — create the schema, then turn sync off:
   - Add `DB_SYNCHRONIZE=true` to `.env`
   - `docker compose up -d --build`
   - Wait for the API log (`Garba Booking API listening`), then remove
     `DB_SYNCHRONIZE` from `.env` and `docker compose up -d --force-recreate api`
5. In the Oracle console, open ports **8080/8081** (security list) and in the
   VM firewall (`sudo iptables`/ufw). Postgres and the API port stay
   loopback-only (already the case in compose).
6. After first login, set `SEED_ENABLED=false` in `.env` and recreate the api
   container. Change the seeded admin password via the staff UI flow
   (forgot-password needs SMTP — or update it by resetting in the DB).
7. Optional free domain + HTTPS: point a DuckDNS subdomain
   (duckdns.org, free) at the VM IP and front the stack with a Caddy
   container terminating TLS automatically. Set `WEB_PORTAL_URL`,
   `API_PUBLIC_URL`, and `CORS_ORIGIN` to the public domain(s).

## Option B: managed free tiers (split stack)

| Piece | Free host | Notes |
|---|---|---|
| Postgres | **Neon** (neon.tech) free | Create DB, copy connection values into `POSTGRES_HOST/PORT/USER/PASSWORD/DB`. First API deploy with `DB_SYNCHRONIZE=true` creates tables; later applies add `apps/api/production-schema.sql` manually. |
| API | **Render** free web service (or Koyeb free) | Build from `apps/api/Dockerfile` (or root `Dockerfile` path in repo settings). Free instances sleep when idle — first request after idle is slow. Set all production env vars (see below). |
| Web + Admin | **Vercel or Netlify** free static hosting | Build each app (`npm run build` in `apps/web` / `apps/admin`), set `VITE_API_URL=https://<your-api-domain>/api`. Dockerfiles/nginx are not used there. |

## Production environment checklist

- `NODE_ENV=production`
- Strong random `AUTH_JWT_SECRET` (≥32 chars) and `POSTGRES_PASSWORD`
  (`./install.sh` generates both for compose deploys)
- `CORS_ORIGIN=https://<web-domain>,https://<admin-domain>` (required in prod)
- `WEB_PORTAL_URL`, `API_PUBLIC_URL`, `ADMIN_PORTAL_URL` — public URLs used
  in emails/links
- `SEED_ENABLED=true` only for the very first boot, then `false`
- SMTP variables set if you want real invite/reset emails; without them the
  API refuses to send mail in production (by design)
- Optional wallet vars (`APPLE_*`, `GOOGLE_WALLET_*`) — see `.env.example`;
  without them the wallet buttons show a "not configured" notice

## Caveats

- Free tiers sleep/suspend: expect cold starts (Render) or paused DB compute
  (Neon). Fine for demos/low traffic, not for a live festival gate rush.
- Always Free capacity can be hard to get in some regions — retry other
  regions/home regions.
- Back up the Postgres volume/database regularly; free tiers offer no SLA.
- Existing production database? Apply `apps/api/production-schema.sql`
  before first boot of the new build (it is idempotent).
