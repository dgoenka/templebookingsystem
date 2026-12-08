# Temple Garba Festival Booking & Volunteer Door System

A full-stack, containerized monorepo for booking Garba festival passes, automatically optimizing Family Passes, generating stored receipts, and empowering temple door volunteers with a live check-in list.

## Tech Stack
- **Monorepo:** npm workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Shared Library (`@garba/shared`):** TypeScript domain models, deterministic pricing & Family Pass optimization engine, shared validation rules, and locale metadata.
- **Backend (`@garba/api`):** NestJS, TypeORM, PostgreSQL, Swagger/OpenAPI (`/api/docs`), and a pluggable `IStorageProvider` (`local` filesystem by default, `s3` adapter ready).
- **Frontend (`@garba/web`):** React 19, Material UI (MUI v6 strictly), Vite, Atomic Design (`atoms`, `molecules`, `organisms`, `templates`, `pages`), and `i18next` supporting **8 languages** (`en`, `hi`, `bn`, `gu`, `ta`, `te`, `kn`, `ml`).
- **Containerization:** Dockerfiles for API & Web + `docker-compose.yml` (PostgreSQL 16 + NestJS + Nginx/React).

## Quick Start

### Option 1: One-step Installation Script + Docker
```bash
chmod +x install.sh
./install.sh
docker-compose up --build -d
```
- **Booking & Volunteer Web App:** http://localhost:8080
- **Volunteer Door List:** http://localhost:8080/volunteers
- **Organizer Config (Prices, Ages, Nights):** http://localhost:8080/admin
- **Swagger / OpenAPI Docs:** http://localhost:3001/api/docs

### Option 2: Local Development
1. Copy `.env.example` to `.env` and ensure PostgreSQL is running.
2. Run `npm install && npm run build:shared`.
3. Start API: `npm run dev:api` (Swagger at `http://localhost:3001/api/docs`).
4. Start Web: `npm run dev:web` (Vite at `http://localhost:5173`).

## Project Organization
```text
├── packages/shared/src/
│   ├── i18n/          # Supported locales metadata (8 languages)
│   ├── models/        # Shared TypeScript interfaces (Config, Booking, PricingBreakdown)
│   ├── pricing/       # Pure pricing & Family Pass bundling engine + unit tests
│   └── validation/    # Shared payer age & selection validation
├── apps/api/src/
│   └── modules/
│       ├── config/    # DB-backed configurable pricing, age bands, and festival nights
│       ├── bookings/  # Server-side quote, booking creation, simulated payment, receipt storage
│       ├── volunteers/# Searchable door list, live stats, and check-in toggle
│       ├── storage/   # IStorageProvider (LocalStorageProvider & S3StorageProvider)
│       └── seed/      # Auto-seeds default config + 7 realistic sample bookings on first boot
└── apps/web/src/
    ├── theme/         # Festive, accessible MUI theme
    ├── i18n/          # Translations: en, hi, bn, gu, ta, te, kn, ml
    ├── services/      # Typed REST client
    ├── hooks/         # Custom React hooks
    └── components/
        ├── atoms/     # PriceTag, StatusChip, LanguageSelector, SectionHeader
        ├── molecules/ # QuantityStepper, DaySelectionCard, PriceBreakdownList
        ├── organisms/ # Navbar, BookingConfigurator, ConfirmationReceipt, VolunteerDoorBoard, AdminConfigForm
        └── templates/ # MainLayout
```

## Product & Edge-Case Decisions
1. **No Hardcoded Prices or Ages:** All ticket prices, age thresholds (`adultMinAge: 12`, `childMinAge: 5`, `payerMinAge: 18`), Family Pass ratios (`2 adults + 2 children`), and festival nights are stored in PostgreSQL (`festival_configs`) and editable at `/admin` or `PUT /api/config`.
2. **Automatic Family Pass Optimization:** Whenever a booking has at least `familyPassAdults` + `familyPassChildren` on the same festival night (and the Family Pass price is cheaper than individual day passes), the shared pricing engine automatically bundles them into Family Passes and displays the exact savings.
3. **All-Days + Specific-Night Mixing:** One booking can combine All-Days passes (e.g., parents attending every night) with specific-night passes (e.g., visiting relatives on Night 6 & 7) plus Dandiya stick pairs. If individual day selections reach the All-Days break-even point, a non-intrusive tip banner suggests switching.
4. **Under-5 Free Tracking:** Children under `childMinAge` are tracked at `$0` so temple door volunteers have accurate headcounts without charging families.
5. **Authoritative Server Pricing:** The frontend computes instant 0ms live totals via `@garba/shared`, and the NestJS backend recalculates and validates everything server-side before saving.
6. **Configurable Storage Provider:** Receipts are saved as JSON artifacts via `IStorageProvider` (`STORAGE_PROVIDER=local` -> `./storage/receipts/`, or `STORAGE_PROVIDER=s3` for S3-compatible object storage).
