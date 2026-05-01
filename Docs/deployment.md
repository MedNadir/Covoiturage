# Deployment and Environment Setup

## Local Setup (recommended)
Use `setup.ps1` from repository root:

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
```

What it covers:
- validates required tooling
- prepares `.env` files from examples
- starts required Docker services
- initializes backend dependencies and Prisma workflow

## Docker Infrastructure
Main compose file: `docker-compose.yml`

Services:
- `postgres` (PostGIS-enabled image)
- `redis`

Common commands:

```bash
docker compose up -d
docker compose ps
docker compose down
```

## Prisma Lifecycle
Schema location:
- `backend/prisma/schema.prisma`

Migration flow:

```bash
npm --prefix backend install
npx prisma migrate deploy --schema backend/prisma/schema.prisma
npx prisma generate --schema backend/prisma/schema.prisma
```

Development migration flow (when schema evolves):

```bash
npx prisma migrate dev --schema backend/prisma/schema.prisma
```

## Build/Run Basics
- Backend dev: `npm --prefix backend run start:dev`
- Frontend dev: `npm --prefix frontend run dev`
- Backend build: `npm --prefix backend run build`
- Frontend build: `npm --prefix frontend run build`

## Safety Notes
- Do not commit secrets (`.env`, tokens, private keys).
- Keep generated artifacts out of Git tracking (`dist`, `build`, `coverage`, `node_modules`).
- Use branch + commit conventions tied to Jira keys for traceability.
