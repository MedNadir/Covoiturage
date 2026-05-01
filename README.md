# Covoiturage-06

Application web de covoiturage : publication de trajets, recherche par proximité, réservation et paiement en ligne.
Stack : **NestJS** (API) + **React/Vite** (UI) + **PostgreSQL/PostGIS** + **Stripe** + **Mapbox**.

---

## Installation zéro avec setup.ps1

Pré-requis : **PowerShell 7+**, **Docker Desktop démarré**, **Node.js 20+**.

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\setup.ps1
```

Le script (interactif par défaut) :

1. Vérifie la structure projet et `.gitignore` (`.env`, `backend/.env`, `frontend/.env`).
2. Vérifie Docker, lance PostgreSQL via `docker compose` (port `5433`), attend `pg_isready`.
3. Crée `backend/.env` depuis `.env.example`, force `DATABASE_URL` sur le Postgres Docker, génère un `JWT_SECRET` sécurisé si absent.
4. **Demande de manière interactive** (saisie masquée `-AsSecureString`) :
   - `MAPBOX_TOKEN` (backend uniquement, attendu `pk.…`)
   - `STRIPE_SECRET_KEY` (`sk_…`)
   - `STRIPE_WEBHOOK_SECRET` (`whsec_…`)
5. Crée `frontend/.env` depuis `.env.example`, initialise `VITE_API_BASE_URL`, demande `VITE_STRIPE_PUBLISHABLE_KEY` (`pk_…`).
6. Valide les variables requises (placeholders `CHANGE_ME` / `pk_test_xxx` détectés).
7. `npm install` backend + frontend, `prisma generate`, `prisma migrate deploy`, builds.
8. Affiche les commandes pour lancer le dev et le webhook Stripe.

### Mode non-interactif (CI / re-run)

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1 -NonInteractive
```

Aucune saisie demandée : les valeurs déjà présentes dans `.env` sont conservées, `JWT_SECRET` est généré si absent, et la liste des variables manquantes est affichée à la fin.

### Garanties

- Mapbox passe **uniquement** par le proxy backend (`/api/v1/geocoding/*`). Aucun token Mapbox n'est jamais écrit dans `frontend/.env`.
- Les secrets sont masqués dans tous les logs (`abcd****wxyz`).
- Aucun `.env` n'est jamais commité (vérification `.gitignore` automatique).
- Re-runnable sans casse : les variables existantes ne sont pas écrasées sans saisie explicite.

### Webhook Stripe en local

```powershell
stripe login
stripe listen --forward-to localhost:3000/api/v1/payment/webhook
```

Copier le `whsec_…` affiché dans `backend/.env` (`STRIPE_WEBHOOK_SECRET`), puis relancer `setup.ps1` (ou éditer manuellement).

### Configuration des services externes

- **Google OAuth**
  - Créer/récupérer `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans Google Cloud Console.
  - Définir `GOOGLE_CALLBACK_URL` (local: `http://localhost:3000/api/v1/auth/google/callback`).
  - Lien officiel: [https://console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials)
- **Stripe**
  - Récupérer `STRIPE_SECRET_KEY` dans Stripe Dashboard (mode test).
  - Créer/récupérer `STRIPE_WEBHOOK_SECRET` dans la section webhooks.
  - Variables backend: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_API_VERSION`, `STRIPE_CURRENCY`.
  - Liens officiels:
    - [https://dashboard.stripe.com/test/apikeys](https://dashboard.stripe.com/test/apikeys)
    - [https://dashboard.stripe.com/test/webhooks](https://dashboard.stripe.com/test/webhooks)
- **Mapbox**
  - Récupérer `MAPBOX_TOKEN` dans la section access tokens.
  - Lien officiel: [https://account.mapbox.com/access-tokens/](https://account.mapbox.com/access-tokens/)
- **SendGrid**
  - Vérifier l’expéditeur (`EMAIL_FROM`) puis créer `SENDGRID_API_KEY`.
  - Variables backend: `SENDGRID_API_KEY`, `EMAIL_FROM`, `FRONTEND_URL`.
  - Liens officiels:
    - [https://app.sendgrid.com/settings/sender_auth/senders](https://app.sendgrid.com/settings/sender_auth/senders)
    - [https://app.sendgrid.com/settings/api_keys](https://app.sendgrid.com/settings/api_keys)

Rappel sécurité: ne mettez jamais de secrets réels dans le repo, et ne les copiez jamais dans le README.

Pour la suite (Mapbox, Stripe, lancement dev/prod), voir les sections 5 à 9 ci-dessous.

---

## Sommaire

1. [Introduction](#1-introduction)
2. [Stack technique](#2-stack-technique)
3. [Architecture globale](#3-architecture-globale)
4. [Installation complète](#4-installation-complète)
5. [Base de données](#5-base-de-données)
6. [Variables d'environnement](#6-variables-denvironnement)
7. [Configuration Stripe](#7-configuration-stripe)
8. [Configuration Mapbox](#8-configuration-mapbox)
9. [Lancer le projet](#9-lancer-le-projet)
10. [Fonctionnement du paiement](#10-fonctionnement-du-paiement)
11. [Fonctionnement de la recherche](#11-fonctionnement-de-la-recherche)
12. [Modules backend principaux](#12-modules-backend-principaux)
13. [Tests manuels](#13-tests-manuels)
14. [Debug et erreurs fréquentes](#14-debug-et-erreurs-fréquentes)
15. [Outils utiles](#15-outils-utiles)
16. [Sécurité](#16-sécurité)
17. [Checklist finale](#17-checklist-finale)

---

## 1. Introduction

**Covoiturage-06** met en relation des conducteurs et des passagers pour partager un trajet. L'application gère le cycle complet : annonce du trajet, recherche, réservation, paiement, suivi.

### Fonctionnalités principales

- **Inscription / Connexion** : authentification par email + mot de passe, JWT en cookie HTTP-only, refresh automatique, déconnexion sécurisée.
- **Création de trajets** : un conducteur publie un trajet (départ, destination, date, places, prix). Support des trajets récurrents.
- **Recherche** : recherche texte ou recherche **géographique par proximité** (rayon 5 / 10 / 25 km) via PostGIS.
- **Réservation** : un passager réserve une ou plusieurs places. Cycle d'états : `PENDING → ACCEPTED → ACCEPTED_PAYMENT_PENDING → CONFIRMED` (ou `REJECTED / CANCELLED / EXPIRED`).
- **Paiement Stripe** : `PaymentIntent` côté backend, confirmation côté frontend, finalisation via webhook signé. Remboursement automatique si la réservation devient invalide entre temps.
- **Notifications** : temps réel via WebSocket (Socket.IO) pour les nouveaux statuts de réservation.
- **Espace admin** : modération des utilisateurs, des trajets et des réservations.

---

## 2. Stack technique

| Couche | Technologie |
|---|---|
| Frontend | React 18, Vite, TypeScript, TailwindCSS, Leaflet, Socket.IO client |
| Backend | NestJS, TypeScript, Prisma ORM, class-validator, JWT, Throttler, Socket.IO |
| Base de données | PostgreSQL 16 + extension PostGIS 3.4 |
| Paiement | Stripe (PaymentIntent + Webhooks signés) |
| Cartographie | Mapbox (geocoding + tiles) avec fallback OSM |
| Conteneurisation | Docker (image `postgis/postgis:16-3.4`) |

---

## 3. Architecture globale

```
┌──────────────┐         HTTPS        ┌──────────────┐    SQL    ┌────────────────────┐
│   Frontend   │ ───────────────────▶ │   Backend    │ ────────▶ │  PostgreSQL +      │
│ React + Vite │ ◀─────────────────── │   NestJS     │ ◀──────── │  PostGIS           │
└──────┬───────┘   JSON / WebSocket   └──────┬───────┘           └────────────────────┘
       │                                     │
       │ tiles + geocoding                   │ PaymentIntent
       ▼                                     ▼
┌──────────────┐                      ┌──────────────┐
│   Mapbox     │                      │   Stripe     │
└──────────────┘                      └──────┬───────┘
                                             │ webhook signé
                                             ▼
                                      ┌──────────────┐
                                      │  Backend     │
                                      │  /payments/  │
                                      │  webhook     │
                                      └──────────────┘
```

- Le **frontend** ne parle qu'au backend (`/api/v1/*`) et à Mapbox (tuiles + suggestions).
- Le **backend** est l'unique point de contact avec la base, Stripe (clé secrète) et le WebSocket.
- **Stripe** rappelle le backend via webhook signé pour confirmer définitivement les paiements.
- **PostGIS** est utilisé pour la recherche par proximité (`ST_DWithin`, `ST_Distance`).

---

## 4. Installation complète

### 4.1 Prérequis

| Outil | Version |
|---|---|
| Node.js | 20 LTS ou 22 LTS |
| npm | fourni avec Node |
| Docker Desktop | récent |
| Git | récent |

Vérifier :

```bash
node --version
npm --version
docker --version
git --version
```

### 4.2 Cloner le projet

```bash
git clone <url-du-repo>
cd covoiturage-06
```

### 4.3 Installer les dépendances

```bash
npm --prefix backend install
npm --prefix frontend install
```

> Le repo n'a pas de `package.json` racine : tout passe par `--prefix backend` ou `--prefix frontend`.

---

## 4.bis OpenAPI / Swagger

Documentation interactive : `http://localhost:3000/api/v1/docs` une fois le backend démarré.

Génération des types TypeScript pour le frontend :

```bash
# 1) Build backend (genere dist/)
npm --prefix backend run build
# 2) Dump OpenAPI -> backend/openapi.json
npm --prefix backend run openapi:dump
# 3) Genere frontend/src/types/api-generated.ts
npm --prefix frontend run generate:types
```

## 5. Infrastructure locale (Docker Compose)

> **Source de verite : `docker-compose.yml`.** Le fichier definit Postgres + Redis. `setup.ps1` s'appuie sur ce compose ; ne jamais lancer un Redis manuel (`docker run redis ...`) en parallele, cela cree un conflit sur le port `6379`.

```bash
# Lancer toute l'infra (Postgres + Redis)
docker compose up -d

# Verifier l'etat (healthchecks)
docker compose ps

# Arreter et nettoyer
docker compose down
```

Conteneurs gérés :

- `covoiturage-postgres` (Postgres 15 + PostGIS) sur `127.0.0.1:5433`
- `covoiturage-redis` (Redis 7) sur `127.0.0.1:6379` — bind loopback uniquement, jamais expose sur le LAN

Variables backend correspondantes (`backend/.env`) : `DATABASE_URL`, `REDIS_HOST=localhost`, `REDIS_PORT=6379`.

### 5.1 Lancer PostgreSQL + PostGIS avec Docker

> On utilise le port hôte **5433** pour éviter tout conflit avec un PostgreSQL local déjà installé. À adapter dans `DATABASE_URL`.

**PowerShell (Windows)** :

```powershell
docker run --name covoiturage-postgis `
  -e POSTGRES_USER=postgres `
  -e POSTGRES_PASSWORD=postgres `
  -e POSTGRES_DB=covoiturage `
  -p 5433:5432 `
  -d postgis/postgis:16-3.4
```

**Bash (macOS / Linux / Git Bash)** :

```bash
docker run --name covoiturage-postgis \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=covoiturage \
  -p 5433:5432 \
  -d postgis/postgis:16-3.4
```

### 5.2 Vérifier que le conteneur tourne

```bash
docker ps
```

Doit afficher `covoiturage-postgis` avec `0.0.0.0:5433->5432/tcp` et statut `Up`.

### 5.3 Vérifier PostGIS

```bash
docker exec -it covoiturage-postgis psql -U postgres -d covoiturage
```

Dans `psql` :

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
SELECT postgis_full_version();
```

Résultat attendu : une ligne avec `POSTGIS="3.4.x" ...`. Quitter avec `\q`.

### 5.4 Migrations Prisma

```bash
cd backend
npx prisma migrate deploy
npx prisma generate
cd ..
```

- `migrate deploy` applique toutes les migrations existantes (idempotent).
- `generate` régénère le client Prisma typé.

> En développement, utilise `npx prisma migrate dev` à la place pour créer/jouer une nouvelle migration locale.

---

## 6. Variables d'environnement

Deux fichiers à créer (jamais commités). Les valeurs ci-dessous sont des **placeholders** : remplace par tes vraies clés.

### `backend/.env`

```env
# Base de données (ATTENTION au port 5433 si tu suis le guide Docker ci-dessus)
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/covoiturage?schema=public"

# Authentification
JWT_SECRET="UNE_CHAINE_ALEATOIRE_LONGUE_64_CARACTERES_MINIMUM"
JWT_REFRESH_SECRET="UNE_AUTRE_CHAINE_ALEATOIRE_LONGUE"

# CORS (origine du frontend)
CORS_ORIGIN="http://localhost:5173"

# Stripe (côté serveur — JAMAIS exposer)
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."

# Mapbox (token serveur pour le proxy de tuiles)
MAPBOX_ACCESS_TOKEN="pk.eyJ..."
```

### `frontend/.env`

```env
# URL de l'API backend
VITE_API_BASE_URL="http://localhost:3000/api/v1"

# Token Mapbox public (commence par pk.)
VITE_MAPBOX_TOKEN="pk.eyJ..."

# Clé publique Stripe (commence par pk_test_ ou pk_live_)
VITE_STRIPE_PUBLISHABLE_KEY="pk_test_..."
```

### Règles

- `backend/.env` = **secrets serveur**.
- `frontend/.env` = **clés publiques uniquement** (toutes les variables `VITE_*` finissent dans le bundle navigateur — supposer qu'elles sont publiques).
- **Jamais** de `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` ou `JWT_SECRET` côté frontend.
- Toujours vérifier `git status` avant de committer pour confirmer que `.env` n'est pas ajouté.

---

## 7. Configuration Stripe

### 7.1 Récupérer les clés API

1. Aller sur [https://dashboard.stripe.com](https://dashboard.stripe.com).
2. Créer un compte (gratuit) ou se connecter.
3. S'assurer d'être en **mode Test** (toggle en haut à droite).
4. Menu de gauche → **Developers** → **API keys**.
5. Copier :
   - **Publishable key** (`pk_test_...`) → `frontend/.env` → `VITE_STRIPE_PUBLISHABLE_KEY`
   - **Secret key** (`sk_test_...`) → `backend/.env` → `STRIPE_SECRET_KEY`

### 7.2 Configurer le webhook (en local)

1. Installer Stripe CLI : voir [https://stripe.com/docs/stripe-cli](https://stripe.com/docs/stripe-cli) (scoop, brew, ou installeur Windows).
2. Se connecter une fois :
   ```bash
   stripe login
   ```
3. Lancer le forward vers le backend local :
   ```bash
   stripe listen --forward-to localhost:3000/api/v1/payments/webhook
   ```
4. La CLI affiche `Ready! Your webhook signing secret is whsec_xxx`. Copier cette valeur.
5. La coller dans `backend/.env` :
   ```env
   STRIPE_WEBHOOK_SECRET="whsec_..."
   ```
6. Redémarrer le backend pour que la nouvelle valeur soit chargée.

### 7.3 Tester le webhook

Dans un autre terminal :

```bash
stripe trigger payment_intent.succeeded
```

Le backend doit logger `stripe_diag_webhook_received` puis traiter l'événement.

---

## 8. Configuration Mapbox

1. Aller sur [https://www.mapbox.com](https://www.mapbox.com) et créer un compte gratuit.
2. Se connecter, cliquer sur l'avatar → **Account**.
3. Aller dans **Tokens** ([https://account.mapbox.com/access-tokens/](https://account.mapbox.com/access-tokens/)).
4. Cliquer **Create a token**.
5. Pour le **frontend** : token avec scopes publics (`styles:read`, `fonts:read`, `tiles:read`, `geocoding`).
6. Copier le token (`pk.eyJ...`) → `frontend/.env` → `VITE_MAPBOX_TOKEN`.
7. Pour le **backend** (proxy de tuiles), créer un second token (peut être identique en dev) → `backend/.env` → `MAPBOX_ACCESS_TOKEN`.

---

## 9. Lancer le projet

Deux terminaux, depuis la racine du projet.

### Backend

```bash
npm --prefix backend run start:dev
```

Disponible sur **http://localhost:3000** (préfixe API : `/api/v1`).

### Frontend

```bash
npm --prefix frontend run dev
```

Disponible sur **http://localhost:5173**.

### Builds production

```bash
npm --prefix backend run build
npm --prefix frontend run build
```

---

## 10. Fonctionnement du paiement

### Vue d'ensemble

```
Passager clique « Payer »
      │
      ▼
[Frontend]  POST /payments/intents (Idempotency-Key)
      │
      ▼
[Backend]   crée Payment + PaymentIntent Stripe
            renvoie clientSecret
      │
      ▼
[Frontend]  Stripe.confirmCardPayment(clientSecret)
      │
      ▼
[Stripe]    redirige succès → confirme côté frontend
      │
      ▼
[Stripe]    envoie webhook payment_intent.succeeded
      │
      ▼
[Backend]   /payments/webhook
            - vérifie signature
            - persiste StripeWebhookEvent
            - met à jour Payment.status = succeeded
            - finalise la Reservation (CONFIRMED)
            - emit notification Socket.IO
```

### Règles métier

- Avant de créer un PaymentIntent : trip non expiré, places suffisantes, réservation valide.
- Si à la confirmation la réservation est devenue invalide (capacité, trip parti) → **remboursement automatique** Stripe.
- Idempotence : un même `Idempotency-Key` côté création produit toujours le même Payment.
- Le webhook est protégé par signature (`stripe.webhooks.constructEvent`) et par un dédup via `StripeWebhookEvent.stripeEventId` unique.

### Ne pas modifier

Le module paiement et le webhook Stripe sont **stables**. Toute modification doit passer par une revue dédiée.

---

## 11. Fonctionnement de la recherche

### Recherche texte

`GET /api/v1/trips?from=Paris&to=Lyon&date=2026-05-01`

Filtre par `ILIKE` sur `departureLabel` et `destinationLabel`. Sert de fallback quand l'utilisateur n'a pas sélectionné de suggestion Mapbox.

### Recherche par proximité (PostGIS)

Quand l'utilisateur sélectionne une suggestion Mapbox, le frontend envoie les coordonnées :

`GET /api/v1/trips?departureLat=...&departureLng=...&destinationLat=...&destinationLng=...&radiusKm=10`

Côté backend :

1. Conversion `radiusKm → radiusMeters = radiusKm * 1000`.
2. Filtre via `ST_DWithin` (utilise les index GiST sur `departurePoint` et `destinationPoint` → très rapide).
3. Tri par somme des distances `ST_Distance(départ) + ST_Distance(destination)`.

Exemple SQL (paramétré) :

```sql
SELECT t.*,
       ST_Distance(t."departurePoint",
                   ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)
         AS "departureDistanceMeters",
       ST_Distance(t."destinationPoint",
                   ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography)
         AS "destinationDistanceMeters"
FROM "Trip" t
WHERE ST_DWithin(t."departurePoint",
                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $5)
  AND ST_DWithin(t."destinationPoint",
                 ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5)
ORDER BY "departureDistanceMeters" + "destinationDistanceMeters" ASC;
```

> Attention : `ST_MakePoint(lng, lat)` — longitude **avant** latitude.

Rayons disponibles : **5 km / 10 km / 25 km** (défaut **10 km**).

---

## 12. Modules backend principaux

| Module | Rôle |
|---|---|
| `auth` | Inscription, login, refresh, logout, JWT cookies |
| `user` | Profil, mise à jour, mode conducteur/passager |
| `trip` | CRUD trajets (incluant récurrents), recherche texte + proximité PostGIS |
| `reservation` | Cycle de vie des réservations, expiration automatique, capacité |
| `payment` | Création PaymentIntent, confirmation, finalisation |
| `payment/webhook` | Réception et traitement des événements Stripe (signés) |
| `payment-recovery` | Retry asynchrone des webhooks Stripe en échec retryable |
| `geocoding` | Proxy Mapbox (suggest, reverse, route, tiles) avec rate limiting |
| `notification` | Notifications temps réel Socket.IO |
| `admin` | Endpoints réservés aux admins (utilisateurs, trajets, réservations, paiements) |
| `metrics` | Compteurs Prometheus (succès / échecs webhooks, etc.) |

---

## 13. Tests manuels

### Cycle complet

1. **Créer un compte conducteur** → se connecter.
2. **Publier un trajet** : Ottawa → Gatineau, demain 10h, 3 places, 8 €.
3. Se déconnecter, **créer un compte passager**, se connecter.
4. **Rechercher** Ottawa → Gatineau, rayon 10 km → le trajet apparaît.
5. **Réserver 1 place** → réservation `PENDING`.
6. (Côté conducteur) **Accepter** la réservation → état `ACCEPTED_PAYMENT_PENDING`.
7. (Côté passager) **Payer** avec la carte de test Stripe `4242 4242 4242 4242`, exp future, CVC `123`.
8. Vérifier dans le terminal `stripe listen` la réception de `payment_intent.succeeded`.
9. Côté frontend : statut passe à `CONFIRMED`, notification temps réel reçue.

### Vérifications base

```sql
-- Le paiement est passé
SELECT id, status, "paymentIntentId", "reservationId" FROM "Payment" ORDER BY "createdAt" DESC LIMIT 5;

-- Le webhook est tracé
SELECT id, type, outcome, "paymentIntentId" FROM "StripeWebhookEvent" ORDER BY "createdAt" DESC LIMIT 5;

-- La réservation est confirmée
SELECT id, status FROM "Reservation" ORDER BY "createdAt" DESC LIMIT 5;
```

### Tests automatisés

```bash
npm --prefix backend test
npm --prefix backend test -- --testPathPatterns="payment|reservation"
```

---

## 14. Debug et erreurs fréquentes

| Symptôme | Cause probable | Solution |
|---|---|---|
| Port `5432` déjà occupé | PostgreSQL local installé | Utiliser le port hôte `5433` (déjà fait dans ce guide) |
| `extension "postgis" is not available` | PostgreSQL standard sans PostGIS | Utiliser l'image `postgis/postgis:16-3.4` |
| `psql: command not found` | PATH incomplet | Ajouter `C:\Program Files\PostgreSQL\16\bin` au PATH ou passer par `docker exec` |
| Prisma : `Environment variable not found: DATABASE_URL` | `.env` mal placé | Le fichier doit être dans `backend/.env`, pas à la racine |
| Webhook Stripe non reçu | `stripe listen` non lancé ou mauvaise URL | Lancer `stripe listen --forward-to localhost:3000/api/v1/payments/webhook` |
| Webhook reçu mais 200 sans Payment créé | Le PI n'a jamais été créé via l'API (ex: `stripe trigger` direct) | Normal — `payment_intent.succeeded` ne crée jamais de Payment, il met à jour |
| `Stripe non configuré` au boot | `STRIPE_SECRET_KEY` manquant ou `.env` non rechargé | Renseigner la clé puis redémarrer le backend |
| CORS bloqué dans le navigateur | `CORS_ORIGIN` ne correspond pas à l'URL frontend | Mettre `CORS_ORIGIN="http://localhost:5173"` |
| 401 inattendu sur le frontend | Cookie de session expiré | Le client tente un refresh automatique ; sinon se reconnecter |
| 429 sur les endpoints du dashboard | Polling trop fréquent | Connue : voir audit dashboard (backoff à ajouter) |
| Carte vide à l'ouverture | Token Mapbox absent ou expiré | Vérifier `VITE_MAPBOX_TOKEN` et recharger |
| Aucun résultat en recherche proximité | `lat`/`lng` inversés ou `departurePoint` non rempli | Vérifier `SELECT * FROM "Trip" WHERE "departurePoint" IS NULL` |

---

## 15. Outils utiles

- **Prisma Studio** : visualiser/éditer la base graphiquement
  ```bash
  npx prisma studio --schema backend/prisma/schema.prisma
  ```
- **psql via Docker** : `docker exec -it covoiturage-postgis psql -U postgres -d covoiturage`
- **Stripe Dashboard** : [https://dashboard.stripe.com/test/payments](https://dashboard.stripe.com/test/payments) pour voir les PaymentIntents en mode Test.
- **Stripe CLI** : `stripe listen`, `stripe trigger <event>`, `stripe logs tail`.
- **Docker Desktop** : interface graphique pour démarrer/stopper le conteneur DB.
- **DevTools navigateur** : onglet Network pour suivre les requêtes API et leur statut.

---

## 16. Sécurité

### Règles non négociables

- **`.env` ne doit jamais être commité.** Il est dans `.gitignore`. Vérifier avec `git check-ignore backend/.env frontend/.env`.
- **`STRIPE_SECRET_KEY`** ne doit exister **qu'à un seul endroit** : `backend/.env`.
- **`STRIPE_WEBHOOK_SECRET`** : idem, `backend/.env` uniquement.
- **`JWT_SECRET`** : `backend/.env` uniquement, valeur aléatoire d'au moins 64 caractères.
- **Token Mapbox serveur** : `backend/.env`. Le token frontend (préfixé `pk.`) est public **par nature** mais limiter ses scopes.
- Si une clé secrète est leakée : la **régénérer immédiatement** dans le dashboard correspondant. Un `git revert` ne suffit pas (l'historique reste public).
- Le **webhook Stripe** vérifie systématiquement la signature avant tout traitement. Ne pas désactiver cette vérification.
- Les requêtes SQL raw PostGIS utilisent des **paramètres liés** (`$1`, `$2`...) — jamais d'interpolation directe.
- Les routes admin sont protégées par un guard de rôle ; ne pas y exposer de logique métier sensible.

---

## 17. Checklist finale

Avant de considérer l'environnement fonctionnel :

- [ ] `docker ps` montre `covoiturage-postgis` en `Up` sur le port `5433`.
- [ ] `SELECT postgis_full_version();` retourne une version (PostGIS activé).
- [ ] `npx prisma migrate deploy` exécuté sans erreur.
- [ ] `backend/.env` contient `DATABASE_URL`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `MAPBOX_ACCESS_TOKEN`.
- [ ] `frontend/.env` contient `VITE_API_BASE_URL`, `VITE_MAPBOX_TOKEN`, `VITE_STRIPE_PUBLISHABLE_KEY`.
- [ ] `npm --prefix backend run start:dev` démarre sans erreur (port 3000).
- [ ] `npm --prefix frontend run dev` démarre sans erreur (port 5173).
- [ ] La page d'accueil se charge dans le navigateur.
- [ ] Inscription + connexion fonctionnent.
- [ ] Création d'un trajet fonctionne, le trajet apparaît dans la recherche.
- [ ] Recherche par proximité (Mapbox sélectionné) retourne des résultats triés par distance.
- [ ] Recherche texte (sans suggestion Mapbox) fonctionne aussi.
- [ ] `stripe listen` reçoit les événements et le backend log `stripe_diag_webhook_received`.
- [ ] Un paiement test (`4242 4242 4242 4242`) confirme la réservation.
- [ ] `npm --prefix backend run build` → exit 0.
- [ ] `npm --prefix frontend run build` → exit 0.
- [ ] Aucun fichier `.env` n'apparaît dans `git status`.
