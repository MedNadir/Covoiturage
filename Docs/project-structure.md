# Project Structure

## Monorepo Layout
- `backend/`: NestJS API with Prisma and PostgreSQL/PostGIS integration.
- `frontend/`: React + Vite web app.
- `Docs/`: functional and technical documentation assets.
- `docker-compose.yml`: local infrastructure (Postgres/PostGIS + Redis).
- `setup.ps1`: automated local setup script.

## Backend Modules (high level)
- `auth/`: login, refresh/logout, JWT strategy and guards.
- `trip/`: trip creation, search, lifecycle and dashboard trip views.
- `reservation/`: reservation workflow, validation, expiration and transitions.
- `payment/`: PaymentIntent, webhook processing, orchestration and reconciliation.
- `geocoding/`: Mapbox proxy endpoints (suggest/reverse/route/tiles).
- `admin/`: admin dashboard APIs and moderation operations.
- `core/`: shared config, guards, filters, interceptors and logger.
- `prisma/`: database access module.

## Frontend Modules (high level)
- `components/`: UI screens and reusable components.
- `hooks/`: dashboard, booking, payment and map interaction logic.
- `contexts/`: auth/session, notifications and app-level state.
- `lib/api/`: typed API client, policies, backoff, idempotency helpers.
- `pages/`: route-level page entries.

## Data and Infra
- Prisma schema and migrations: `backend/prisma/`.
- Local infra: Postgres/PostGIS and Redis via Docker.
- Stripe and Mapbox are integrated via backend services and frontend APIs.
