#!/usr/bin/env node
'use strict';

require('dotenv').config();
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const REQUIRED_ENV = ['JIRA_EMAIL', 'JIRA_TOKEN', 'JIRA_BASE_URL', 'JIRA_PROJECT_KEY'];

const MODULE_PATHS = [
  'backend/src/auth',
  'backend/src/payment',
  'backend/src/reservation',
  'backend/src/trip',
  'backend/src/geocoding',
  'backend/src/common',
  'backend/src/config',
  'backend/prisma',
  'frontend/src',
  'docker-compose.yml',
  'setup.ps1',
  'README.md',
  'Docs',
];

const TARGET_EPICS = [
  'Authentification & Sécurité',
  'Paiement en ligne',
  'Gestion des trajets',
  'Réservations & notifications',
  'Frontend & Dashboard',
  'Infrastructure & Qualité',
];

const PROTECTED_KEYS_NO_RECREATE = new Set(
  Array.from({ length: 45 }, (_, i) => `COV6-${208 + i}`),
);

const STOPWORDS = new Set([
  'backend',
  'frontend',
  'infra',
  'test',
  'story',
  'task',
  'bug',
  'de',
  'des',
  'du',
  'la',
  'le',
  'les',
  'et',
  'en',
  'pour',
  'avec',
  'sans',
  'sur',
  'dans',
  'route',
  'api',
  'gestion',
  'mise',
  'place',
  'creation',
  'creation',
  'implementation',
  'implémentation',
  'validation',
  'frontend',
  'backend',
]);

const FEATURE_SPECS = [
  {
    id: 'auth-jwt',
    summary: '[BACKEND] Authentification JWT durcie',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/auth'],
    requiredPatterns: ['@nestjs/jwt', 'jwt.strategy', 'jwt-auth.guard'],
    equivalentPhrases: [
      'authentification jwt',
      'securite jwt',
      'connexion sécurisée',
      'backend – authentification jwt',
      'sécurité jwt',
    ],
    descriptionLines: [
      'Audit code: authentification JWT active côté backend.',
      'Validation token + guard + stratégie détectés dans le module auth.',
    ],
  },
  {
    id: 'jwt-strategy',
    summary: '[BACKEND] Implémentation JwtStrategy',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/auth/jwt.strategy.ts'],
    requiredPatterns: ['class JwtStrategy', 'passport-jwt', 'secretOrKey'],
    equivalentPhrases: ['jwtstrategy', 'implémentation jwtstrategy'],
    descriptionLines: ['Classe JwtStrategy détectée et branchée dans auth.module.'],
  },
  {
    id: 'jwt-auth-guard',
    summary: '[BACKEND] Création JwtAuthGuard',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/core/guards/jwt-auth.guard.ts'],
    requiredPatterns: ['class JwtAuthGuard', "AuthGuard('jwt')"],
    equivalentPhrases: ['jwtauthguard', 'guard jwt'],
    descriptionLines: ['Guard JWT global détecté dans core/guards.'],
  },
  {
    id: 'auth-profile-protected',
    summary: '[BACKEND] Protection route GET /auth/profile',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/auth'],
    requiredPatterns: ['@UseGuards(JwtAuthGuard)', "@Get('profile')"],
    equivalentPhrases: ['/auth/profile', 'profil', 'api profil'],
    descriptionLines: ['Route profile protégée par JwtAuthGuard détectée.'],
  },
  {
    id: 'jwt-user-extraction',
    summary: '[BACKEND] Extraction utilisateur depuis JWT',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/common/decorators', 'backend/src/auth'],
    requiredPatterns: ['request.user', 'jwt payload'],
    equivalentPhrases: ['extraction utilisateur depuis jwt', 'jwt payload'],
    descriptionLines: ['Payload JWT exploité pour identifier l’utilisateur courant.'],
  },
  {
    id: 'auth-rate-limiting',
    summary: '[BACKEND] Rate limiting login anti brute-force',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/auth'],
    requiredPatterns: ['LoginThrottlerGuard', '@Throttle', '@UseGuards(LoginThrottlerGuard)'],
    equivalentPhrases: ['rate limiting', 'throttler', 'anti brute force'],
    descriptionLines: ['Throttle dédié login détecté (guard + décorateurs).'],
  },
  {
    id: 'jwt-env-validation',
    summary: '[BACKEND] Validation variables env JWT',
    type: 'Task',
    priority: 'High',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['backend/src/core/config'],
    requiredPatterns: ['JWT_SECRET', 'Joi', 'envValidationSchema'],
    equivalentPhrases: ['validation variables env jwt', 'jwt_secret'],
    descriptionLines: ['Validation des variables JWT détectée via Joi.'],
  },
  {
    id: 'frontend-auth-state',
    summary: '[FRONTEND] Gestion état authentification utilisateur',
    type: 'Story',
    priority: 'Medium',
    epicName: 'Authentification & Sécurité',
    targetStatus: 'done',
    moduleHints: ['frontend/src/contexts/AuthContext.tsx'],
    requiredPatterns: ['AuthContext', 'isAuthenticated', 'refresh'],
    equivalentPhrases: ['gestion état authentification', 'authcontext'],
    descriptionLines: ['Gestion d’état auth détectée côté frontend (AuthContext).'],
  },
  {
    id: 'payment-intent',
    summary: '[BACKEND] Création PaymentIntent Stripe',
    type: 'Task',
    priority: 'High',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment'],
    requiredPatterns: ['createIntent', 'PaymentIntent', 'Stripe'],
    equivalentPhrases: ['paymentintent stripe', 'effectuer un paiement', 'gestion du paiement'],
    descriptionLines: ['Création PaymentIntent Stripe détectée dans le module paiement.'],
  },
  {
    id: 'payment-webhook',
    summary: '[BACKEND] Implémentation webhook Stripe',
    type: 'Task',
    priority: 'High',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment'],
    requiredPatterns: ['@Post(\'webhook\')', 'stripe-signature', 'handleWebhook'],
    equivalentPhrases: ['webhook stripe', 'implémentation webhook stripe'],
    descriptionLines: ['Webhook Stripe signé détecté dans payment controller/service.'],
  },
  {
    id: 'payment-intent-succeeded',
    summary: '[BACKEND] Traitement payment_intent.succeeded',
    type: 'Task',
    priority: 'High',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment/webhook'],
    requiredPatterns: ['payment_intent.succeeded', 'strategy', 'dispatch'],
    equivalentPhrases: ['payment_intent.succeeded', 'traitement payment_intent.succeeded'],
    descriptionLines: ['Stratégie webhook payment_intent.succeeded détectée.'],
  },
  {
    id: 'payment-orchestrator',
    summary: '[BACKEND] Finalisation paiement PaymentOrchestrator',
    type: 'Task',
    priority: 'High',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment/services/payment-orchestrator.service.ts'],
    requiredPatterns: ['PaymentOrchestratorService', 'finalizeSucceededPayment'],
    equivalentPhrases: ['paymentorchestrator', 'finalisation paiement'],
    descriptionLines: ['Finalisation orchestrée du paiement détectée.'],
  },
  {
    id: 'payment-idempotency',
    summary: '[BACKEND] Gestion idempotence paiement',
    type: 'Task',
    priority: 'High',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment', 'backend/src/idempotency'],
    requiredPatterns: ['idempotency-key', 'Idempotency', 'idempot'],
    equivalentPhrases: ['idempotence paiement', 'idempotency'],
    descriptionLines: ['Idempotence de paiement détectée (header + services).'],
  },
  {
    id: 'payment-confirm-fallback',
    summary: '[BACKEND] Endpoint confirmPayment fallback sync',
    type: 'Task',
    priority: 'High',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment/payment.controller.ts', 'backend/src/payment/payment.service.ts'],
    requiredPatterns: [":paymentId/confirm", 'confirmPayment'],
    equivalentPhrases: ['confirmpayment fallback', 'endpoint confirmpayment'],
    descriptionLines: ['Endpoint de confirmation paiement détecté côté backend.'],
  },
  {
    id: 'frontend-payment-flow',
    summary: '[FRONTEND] Parcours paiement utilisateur',
    type: 'Story',
    priority: 'Medium',
    epicName: 'Paiement en ligne',
    targetStatus: 'done',
    moduleHints: ['frontend/src/hooks/usePaymentFlow.ts', 'frontend/src/components/booking/BookingStepPayment.tsx'],
    requiredPatterns: ['usePaymentFlow', 'Stripe', 'confirm'],
    equivalentPhrases: ['parcours paiement utilisateur', 'écran de paiement'],
    descriptionLines: ['Parcours de paiement frontend détecté (hooks + composants).'],
  },
  {
    id: 'trip-entity',
    summary: '[BACKEND] Création entité Trip',
    type: 'Task',
    priority: 'High',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['backend/prisma/schema.prisma'],
    requiredPatterns: ['model Trip', 'departureTime', 'availableSeats'],
    equivalentPhrases: ['modèle trajet', 'entité trip', 'création entité trip'],
    descriptionLines: ['Modèle Trip détecté dans Prisma schema.'],
  },
  {
    id: 'trip-create-api',
    summary: '[BACKEND] API création trajet',
    type: 'Task',
    priority: 'High',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['backend/src/trip/trip.controller.ts'],
    requiredPatterns: ['@Post', 'create', 'trip'],
    equivalentPhrases: ['api création trajet', 'backend – api création trajet'],
    descriptionLines: ['API création trajet détectée dans trip controller/service.'],
  },
  {
    id: 'trip-dto-validation',
    summary: '[BACKEND] Validation données trajet',
    type: 'Task',
    priority: 'High',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['backend/src/trip'],
    requiredPatterns: ['class-validator', 'create-trip.dto', 'trip-search.dto'],
    equivalentPhrases: ['validation données trajet', 'dto'],
    descriptionLines: ['Validation DTO trajet détectée (class-validator).'],
  },
  {
    id: 'frontend-trip-form',
    summary: '[FRONTEND] Formulaire création trajet',
    type: 'Story',
    priority: 'Medium',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['frontend/src/components/PublishRideModal.tsx'],
    requiredPatterns: ['PublishRideModal', 'submit', 'trip'],
    equivalentPhrases: ['formulaire création trajet', 'frontend – formulaire trajet'],
    descriptionLines: ['Formulaire frontend de création trajet détecté.'],
  },
  {
    id: 'trip-search-api',
    summary: '[BACKEND] Recherche trajets disponibles',
    type: 'Task',
    priority: 'High',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['backend/src/trip/trip-query.service.ts', 'backend/src/trip/trip.controller.ts'],
    requiredPatterns: ['search', 'trip', 'ST_DWithin'],
    equivalentPhrases: ['recherche trajets disponibles', 'api recherche', 'recherche de trajets'],
    descriptionLines: ['Recherche trajet backend détectée (API + service).'],
  },
  {
    id: 'frontend-trip-search',
    summary: '[FRONTEND] Recherche et affichage trajets',
    type: 'Story',
    priority: 'Medium',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['frontend/src/components/dashboard', 'frontend/src/hooks/useDashboardSearch.ts'],
    requiredPatterns: ['DashboardSearch', 'getDashboardTrips'],
    equivalentPhrases: ['recherche et affichage trajets', 'recherche + filtres'],
    descriptionLines: ['Recherche/affichage trajets détectés côté frontend.'],
  },
  {
    id: 'reservation-entity',
    summary: '[BACKEND] Création entité Reservation',
    type: 'Task',
    priority: 'High',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['backend/prisma/schema.prisma'],
    requiredPatterns: ['model Reservation', 'seatsReserved', 'status ReservationStatus'],
    equivalentPhrases: ['modèle réservation', 'création entité reservation'],
    descriptionLines: ['Modèle Reservation détecté dans Prisma schema.'],
  },
  {
    id: 'seat-hold',
    summary: '[BACKEND] Implémentation SeatHold',
    type: 'Task',
    priority: 'High',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['backend/src/payment/seat-hold.service.ts', 'backend/prisma/schema.prisma'],
    requiredPatterns: ['SeatHold', 'hold', 'expiresAt'],
    equivalentPhrases: ['seat hold', 'implémentation seathold'],
    descriptionLines: ['SeatHold détecté (service + modèle).'],
  },
  {
    id: 'seat-availability',
    summary: '[BACKEND] Vérification disponibilité places',
    type: 'Task',
    priority: 'High',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['backend/src/reservation/reservation-seat.service.ts', 'backend/src/payment/services/seat-capacity.service.ts'],
    requiredPatterns: ['getRemainingSeats', 'computeCapacity', 'availableSeats'],
    equivalentPhrases: ['vérification disponibilité places', 'gestion des places disponibles'],
    descriptionLines: ['Vérification de capacité et places disponibles détectée.'],
  },
  {
    id: 'reservation-expiration',
    summary: '[BACKEND] Gestion expiration réservation',
    type: 'Task',
    priority: 'High',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['backend/src/reservation/reservation-expiration.service.ts'],
    requiredPatterns: ['ReservationExpirationService', 'EXPIRED', '@Cron'],
    equivalentPhrases: ['gestion expiration réservation', 'expiration'],
    descriptionLines: ['Sweep d’expiration de réservation détecté.'],
  },
  {
    id: 'prisma-transaction',
    summary: '[BACKEND] Transactions Prisma atomicité',
    type: 'Task',
    priority: 'High',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['backend/src/reservation/reservation-create-transaction.service.ts', 'backend/src/payment/services/payment-orchestrator.service.ts'],
    requiredPatterns: ['prisma.$transaction', 'isolationLevel'],
    equivalentPhrases: ['transactions prisma', 'atomicité'],
    descriptionLines: ['Transactions Prisma sérialisables détectées.'],
  },
  {
    id: 'retry-p2034',
    summary: '[BACKEND] Gestion concurrence retry P2034',
    type: 'Task',
    priority: 'High',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['backend/src/reservation/reservation-create-transaction.service.ts', 'backend/src/payment/services/payment-orchestrator.service.ts'],
    requiredPatterns: ['P2034', 'retry', 'Conflit concurrent'],
    equivalentPhrases: ['retry p2034', 'conflit concurrent'],
    descriptionLines: ['Retry explicite sur erreur Prisma P2034 détecté.'],
  },
  {
    id: 'frontend-reserve-trip',
    summary: '[FRONTEND] Réserver un trajet',
    type: 'Story',
    priority: 'Medium',
    epicName: 'Réservations & notifications',
    targetStatus: 'done',
    moduleHints: ['frontend/src/components/BookingFlow.tsx', 'frontend/src/hooks/useBookingWorkflow.ts'],
    requiredPatterns: ['BookingFlow', 'reservation', 'create'],
    equivalentPhrases: ['réserver un trajet', 'demande de réservation'],
    descriptionLines: ['Parcours de réservation frontend détecté.'],
  },
  {
    id: 'frontend-dashboard',
    summary: '[FRONTEND] Création dashboard utilisateur',
    type: 'Task',
    priority: 'Medium',
    epicName: 'Frontend & Dashboard',
    targetStatus: 'done',
    moduleHints: ['frontend/src/components/DashboardContainer.tsx'],
    requiredPatterns: ['DashboardContainer', 'useDashboardData'],
    equivalentPhrases: ['dashboard utilisateur', 'dashboard'],
    descriptionLines: ['Dashboard utilisateur détecté côté frontend.'],
  },
  {
    id: 'frontend-dashboard-backoff',
    summary: '[FRONTEND] Gestion backoff pour éviter 429',
    type: 'Task',
    priority: 'Medium',
    epicName: 'Frontend & Dashboard',
    targetStatus: 'done',
    moduleHints: ['frontend/src/hooks/useDashboardData.ts', 'frontend/src/lib/api/api-backoff.ts'],
    requiredPatterns: ['429', 'backoff', 'computePollingDelay'],
    equivalentPhrases: ['backoff 429', 'gestion backoff', 'endpoint_backoff'],
    descriptionLines: ['Backoff anti-429 détecté dans dashboard + client API.'],
  },
  {
    id: 'frontend-payment-state',
    summary: '[FRONTEND] Gestion états paiement UI',
    type: 'Task',
    priority: 'Medium',
    epicName: 'Frontend & Dashboard',
    targetStatus: 'done',
    moduleHints: ['frontend/src/hooks/usePaymentFlow.ts', 'frontend/src/components/booking/BookingStepPayment.tsx'],
    requiredPatterns: ['displayState', 'paid', 'usePaymentSettlementPolling'],
    equivalentPhrases: ['gestion états paiement ui', 'écran de paiement'],
    descriptionLines: ['États UI de paiement détectés (polling + state machine).'],
  },
  {
    id: 'mapbox-backend-proxy',
    summary: '[BACKEND] Proxy Mapbox geocoding/tiles',
    type: 'Task',
    priority: 'High',
    epicName: 'Gestion des trajets',
    targetStatus: 'done',
    moduleHints: ['backend/src/geocoding'],
    requiredPatterns: ["@Controller('geocoding')", "@Get('tiles/:z/:x/:y')", 'api.mapbox.com'],
    equivalentPhrases: ['proxy mapbox', 'geocoding', 'tiles mapbox'],
    descriptionLines: [
      'Proxy backend détecté pour geocoding + tuiles mapbox (endpoint /geocoding/tiles).',
      'Logique de fallback et cache observée dans GeocodingService.',
    ],
  },
  {
    id: 'leaflet-frontend',
    summary: '[FRONTEND] Intégration Leaflet avec tuiles Mapbox',
    type: 'Story',
    priority: 'Medium',
    epicName: 'Frontend & Dashboard',
    targetStatus: 'done',
    moduleHints: ['frontend/src/components/PublishRideModal.tsx', 'frontend/src/hooks/useDashboardMapDialog.ts'],
    requiredPatterns: ["import L from 'leaflet'", 'leaflet/dist/leaflet.css', 'MAPBOX_PROXY_TILE'],
    equivalentPhrases: ['leaflet', 'tuiles mapbox', 'carte interactive'],
    descriptionLines: [
      'Intégration Leaflet détectée côté frontend.',
      'Consommation des tuiles proxy backend détectée.',
    ],
  },
  {
    id: 'dto-validation',
    summary: '[BACKEND] Validation DTO class-validator',
    type: 'Task',
    priority: 'High',
    epicName: 'Infrastructure & Qualité',
    targetStatus: 'done',
    moduleHints: ['backend/src'],
    requiredPatterns: ['class-validator', 'ValidationPipe'],
    equivalentPhrases: ['validation dto class-validator', 'tests fonctionnels'],
    descriptionLines: ['Validation DTO globale détectée (ValidationPipe + décorateurs).'],
  },
  {
    id: 'csrf-cookie',
    summary: '[BACKEND] Gestion CSRF cookie',
    type: 'Task',
    priority: 'High',
    epicName: 'Infrastructure & Qualité',
    targetStatus: 'done',
    moduleHints: ['backend/src/main.ts', 'backend/src/auth/auth.service.ts'],
    requiredPatterns: ['CSRF', 'csrf_token', 'x-csrf-token'],
    equivalentPhrases: ['gestion csrf cookie', 'csrf'],
    descriptionLines: ['Protection CSRF cookie/header détectée.'],
  },
  {
    id: 'helmet-csp',
    summary: '[BACKEND] Sécurisation headers Helmet CSP',
    type: 'Task',
    priority: 'High',
    epicName: 'Infrastructure & Qualité',
    targetStatus: 'done',
    moduleHints: ['backend/src/main.ts'],
    requiredPatterns: ['helmet(', 'contentSecurityPolicy'],
    equivalentPhrases: ['helmet csp', 'sécurisation headers'],
    descriptionLines: ['Helmet + CSP détectés dans bootstrap backend.'],
  },
  {
    id: 'docker-postgres',
    summary: '[INFRA] Setup Docker Postgres',
    type: 'Task',
    priority: 'Medium',
    epicName: 'Infrastructure & Qualité',
    targetStatus: 'done',
    moduleHints: ['docker-compose.yml', 'README.md'],
    requiredPatterns: ['postgres', 'postgis', 'docker compose'],
    equivalentPhrases: ['setup docker postgres', 'infrastructure locale'],
    descriptionLines: ['Infra Docker Postgres/PostGIS détectée.'],
  },
  {
    id: 'setup-ps1',
    summary: '[INFRA] Script setup.ps1 automatisé',
    type: 'Task',
    priority: 'Medium',
    epicName: 'Infrastructure & Qualité',
    targetStatus: 'done',
    moduleHints: ['setup.ps1'],
    requiredPatterns: ['docker compose', 'backend/.env', 'frontend/.env', 'prisma'],
    equivalentPhrases: ['script setup.ps1 automatisé', 'setup.ps1'],
    descriptionLines: ['Script setup.ps1 automatisé détecté.'],
  },
  {
    id: 'tests-frontend-backend',
    summary: '[TEST] Tests frontend/backend disponibles',
    type: 'Task',
    priority: 'Medium',
    epicName: 'Infrastructure & Qualité',
    targetStatus: 'done',
    moduleHints: ['frontend/src', 'backend/src'],
    requiredPatterns: ['.spec.ts', '.test.ts', '.test.tsx'],
    equivalentPhrases: ['tests frontend vitest', 'tests fonctionnels', 'tests sécurité'],
    descriptionLines: ['Présence de tests frontend/backed détectée dans le code.'],
  },
];

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s/_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenize(value) {
  return normalizeText(value)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

function intersectionCount(setA, setB) {
  let count = 0;
  for (const item of setA) {
    if (setB.has(item)) {
      count += 1;
    }
  }
  return count;
}

function createAdfDescription(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line }],
    })),
  };
}

function formatAxiosError(error) {
  const status = error.response ? error.response.status : 'N/A';
  const data = error.response && error.response.data ? error.response.data : null;
  const errorMessages = data && Array.isArray(data.errorMessages) ? data.errorMessages.join(' | ') : '';
  const fieldErrors =
    data && data.errors && typeof data.errors === 'object'
      ? Object.entries(data.errors)
          .map(([field, message]) => `${field}: ${message}`)
          .join(' | ')
      : '';
  const messageParts = [error.message, errorMessages, fieldErrors].filter(Boolean);
  return `[HTTP ${status}] ${messageParts.join(' | ')}`;
}

function getEnvOrFail() {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name] || !String(process.env[name]).trim());
  if (missing.length > 0) {
    console.error(`Variables d'environnement manquantes: ${missing.join(', ')}`);
    process.exit(1);
  }

  return {
    email: process.env.JIRA_EMAIL.trim(),
    token: process.env.JIRA_TOKEN.trim(),
    baseUrl: process.env.JIRA_BASE_URL.trim().replace(/\/+$/, ''),
    projectKey: process.env.JIRA_PROJECT_KEY.trim(),
  };
}

function buildJiraClient(config) {
  const authToken = Buffer.from(`${config.email}:${config.token}`).toString('base64');
  return axios.create({
    baseURL: `${config.baseUrl}/rest/api/3`,
    timeout: 30000,
    headers: {
      Authorization: `Basic ${authToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });
}

async function fetchAllIssuesByJql(jira, jql, fields) {
  const issues = [];
  let nextPageToken = null;
  let page = 0;

  while (true) {
    const params = {
      jql,
      maxResults: 100,
      fields: fields.join(','),
    };
    if (nextPageToken) {
      params.nextPageToken = nextPageToken;
    }

    const response = await jira.get('/search/jql', { params });
    const data = response.data || {};
    const chunk = Array.isArray(data.issues) ? data.issues : [];
    issues.push(...chunk);

    page += 1;
    const isLast = Boolean(data.isLast);
    nextPageToken = data.nextPageToken || null;
    if (isLast || !nextPageToken) {
      break;
    }
  }

  return issues;
}

async function fetchProjectIssueTypes(jira, projectKey) {
  const response = await jira.get(`/project/${encodeURIComponent(projectKey)}`);
  return Array.isArray(response.data && response.data.issueTypes) ? response.data.issueTypes : [];
}

async function fetchPriorities(jira) {
  const response = await jira.get('/priority');
  return Array.isArray(response.data) ? response.data : [];
}

async function fetchFieldIds(jira) {
  const response = await jira.get('/field');
  const fields = Array.isArray(response.data) ? response.data : [];

  const epicLink = fields.find((field) => {
    const name = normalizeText(field.name);
    const custom = normalizeText(field.schema && field.schema.custom);
    return name === 'epic link' || custom.includes('gh-epic-link');
  });

  const epicName = fields.find((field) => {
    const name = normalizeText(field.name);
    const custom = normalizeText(field.schema && field.schema.custom);
    return name === 'epic name' || custom.includes('gh-epic-label');
  });

  return {
    epicLinkFieldId: epicLink ? epicLink.id : null,
    epicNameFieldId: epicName ? epicName.id : null,
  };
}

function resolveIssueTypeName(requestedType, availableIssueTypes) {
  const normalizedRequested = normalizeText(requestedType);
  const byName = new Map(availableIssueTypes.map((item) => [normalizeText(item.name), item.name]));

  if (byName.has(normalizedRequested)) {
    return byName.get(normalizedRequested);
  }

  const aliases = {
    task: ['Task', 'Tâche', 'Tache'],
    story: ['Story', 'User Story'],
    bug: ['Bug', 'Anomalie'],
  };

  const options = aliases[normalizedRequested] || [requestedType];
  for (const opt of options) {
    const match = byName.get(normalizeText(opt));
    if (match) {
      return match;
    }
  }

  return requestedType;
}

function resolvePriorityName(requestedPriority, availablePriorities) {
  const byName = new Map(availablePriorities.map((item) => [normalizeText(item.name), item.name]));
  const direct = byName.get(normalizeText(requestedPriority));
  if (direct) {
    return direct;
  }

  const aliases = {
    high: ['High', 'Haute', 'Élevée', 'Highest'],
    medium: ['Medium', 'Moyenne'],
    low: ['Low', 'Faible'],
  };

  const options = aliases[normalizeText(requestedPriority)] || [requestedPriority];
  for (const opt of options) {
    const match = byName.get(normalizeText(opt));
    if (match) {
      return match;
    }
  }

  return requestedPriority;
}

function resolveEpicIssueType(issueTypes) {
  const byName = new Map(issueTypes.map((item) => [normalizeText(item.name), item]));
  if (byName.has('epic')) {
    return byName.get('epic');
  }
  for (const issueType of issueTypes) {
    if (normalizeText(issueType.name).includes('epic')) {
      return issueType;
    }
  }
  return null;
}

function isTextFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const binaryExts = new Set([
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.ico',
    '.pdf',
    '.zip',
    '.exe',
    '.dll',
    '.node',
    '.woff',
    '.woff2',
  ]);
  return !binaryExts.has(ext);
}

function walkFiles(targetPath, acc) {
  if (!fs.existsSync(targetPath)) {
    return;
  }
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    acc.push(targetPath);
    return;
  }
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    const child = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(child, acc);
    } else if (entry.isFile()) {
      acc.push(child);
    }
  }
}

function readLocalModules(rootDir) {
  const moduleReports = [];
  const files = [];

  for (const rel of MODULE_PATHS) {
    const absolute = path.resolve(rootDir, rel);
    const exists = fs.existsSync(absolute);
    moduleReports.push({
      module: rel,
      exists,
      absolute,
    });
    if (!exists) {
      continue;
    }
    walkFiles(absolute, files);
  }

  const uniqFiles = Array.from(new Set(files));
  const textFiles = uniqFiles.filter((filePath) => isTextFile(filePath));
  const corpus = [];
  for (const filePath of textFiles) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      corpus.push({
        filePath,
        relative: path.relative(rootDir, filePath).replace(/\\/g, '/'),
        content,
        contentLower: content.toLowerCase(),
        lines: content.split(/\r?\n/),
      });
    } catch {
      // ignore unreadable file
    }
  }

  return { moduleReports, corpus };
}

function featureMatchEvidence(feature, corpus) {
  const pathHints = Array.isArray(feature.moduleHints) ? feature.moduleHints : [];
  const candidateFiles =
    pathHints.length === 0
      ? corpus
      : corpus.filter((doc) =>
          pathHints.some((hint) => normalizeText(doc.relative).includes(normalizeText(hint))),
        );

  const requiredPatterns = Array.isArray(feature.requiredPatterns) ? feature.requiredPatterns : [];
  const patternHits = new Map();
  const evidences = [];

  for (const pattern of requiredPatterns) {
    patternHits.set(pattern, false);
  }

  for (const doc of candidateFiles) {
    for (const pattern of requiredPatterns) {
      if (patternHits.get(pattern)) {
        continue;
      }
      const regex = new RegExp(String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const lineIndex = doc.lines.findIndex((line) => regex.test(line));
      if (lineIndex >= 0) {
        patternHits.set(pattern, true);
        evidences.push({
          file: doc.relative,
          line: lineIndex + 1,
          excerpt: doc.lines[lineIndex].trim().slice(0, 180),
        });
      }
    }
  }

  const implemented = requiredPatterns.every((pattern) => patternHits.get(pattern));
  return { implemented, evidences };
}

function findEquivalentIssue(feature, jiraIssues) {
  const featureSummaryNorm = normalizeText(feature.summary);
  const featurePhrases = [feature.summary, ...(feature.equivalentPhrases || [])];
  const featurePhraseNorms = featurePhrases.map((value) => normalizeText(value)).filter(Boolean);
  const featureTokens = new Set(tokenize(featurePhrases.join(' ')));

  let best = null;

  for (const issue of jiraIssues) {
    const summary = issue.fields && issue.fields.summary ? issue.fields.summary : '';
    const issueNorm = normalizeText(summary);

    let direct = false;
    if (issueNorm === featureSummaryNorm || issueNorm.includes(featureSummaryNorm) || featureSummaryNorm.includes(issueNorm)) {
      direct = true;
    } else {
      direct = featurePhraseNorms.some((phrase) => phrase && (issueNorm.includes(phrase) || phrase.includes(issueNorm)));
    }
    if (direct) {
      return issue;
    }

    const issueTokens = new Set(tokenize(summary));
    const inter = intersectionCount(featureTokens, issueTokens);
    const minSize = Math.max(1, Math.min(featureTokens.size, issueTokens.size));
    const overlap = inter / minSize;

    if (inter >= 2 && overlap >= 0.6) {
      return issue;
    }

    if (!best || overlap > best.overlap) {
      best = { issue, overlap, inter };
    }
  }

  if (best && best.inter >= 3 && best.overlap >= 0.5) {
    return best.issue;
  }
  return null;
}

function chooseStatusTransition(transitions, targetBucket) {
  const doneCandidates = ['Terminé(e)', 'Terminé', 'Done', 'Fait', 'Closed', 'Completed'];
  const todoCandidates = ['À faire', 'A faire', 'To Do', 'Open', 'Backlog'];
  const candidates = targetBucket === 'done' ? doneCandidates : todoCandidates;
  const targetCategory = targetBucket === 'done' ? 'done' : 'new';

  for (const candidate of candidates) {
    const found = transitions.find((transition) => {
      const name = transition && transition.to && transition.to.name ? transition.to.name : '';
      return normalizeText(name) === normalizeText(candidate);
    });
    if (found) {
      return found;
    }
  }

  for (const transition of transitions) {
    const name = transition && transition.to && transition.to.name ? transition.to.name : '';
    if (candidates.some((candidate) => normalizeText(name).includes(normalizeText(candidate)))) {
      return transition;
    }
  }

  for (const transition of transitions) {
    const category =
      transition && transition.to && transition.to.statusCategory && transition.to.statusCategory.key
        ? transition.to.statusCategory.key
        : '';
    if (normalizeText(category) === targetCategory) {
      return transition;
    }
  }

  return null;
}

async function ensureTargetEpics(context) {
  const { jira, projectKey, issueTypes, epicNameFieldId, jiraIssues, report } = context;

  const epicType = resolveEpicIssueType(issueTypes);
  if (!epicType) {
    report.apiErrors.push({
      scope: 'resolve epic issue type',
      message: 'Type Epic introuvable dans le projet.',
    });
    return new Map();
  }

  const existingEpics = jiraIssues.filter((issue) => normalizeText(issue.fields?.issuetype?.name) === normalizeText(epicType.name));
  const epicMap = new Map();

  for (const target of TARGET_EPICS) {
    const targetNorm = normalizeText(target);
    const found = existingEpics.find((issue) => {
      const summary = issue.fields && issue.fields.summary ? issue.fields.summary : '';
      const issueNorm = normalizeText(summary);
      return issueNorm.includes(targetNorm) || targetNorm.includes(issueNorm);
    });
    if (found) {
      epicMap.set(targetNorm, found.key);
      report.epicsFound.push({ key: found.key, summary: found.fields.summary });
      continue;
    }

    const fields = {
      project: { key: projectKey },
      summary: target,
      issuetype: { id: epicType.id },
      description: createAdfDescription([
        `Epic créé automatiquement lors de l'enrichissement Jira depuis le code.`,
        `Projet: ${projectKey}`,
      ]),
    };
    if (epicNameFieldId) {
      fields[epicNameFieldId] = target;
    }

    try {
      const response = await jira.post('/issue', { fields });
      const epicKey = response.data && response.data.key ? response.data.key : '(clé inconnue)';
      epicMap.set(targetNorm, epicKey);
      report.epicsCreated.push({ key: epicKey, summary: target });
    } catch (error) {
      if (epicNameFieldId) {
        const fieldErrors = error.response && error.response.data && error.response.data.errors ? error.response.data.errors : {};
        if (Object.prototype.hasOwnProperty.call(fieldErrors, epicNameFieldId)) {
          try {
            const retryFields = { ...fields };
            delete retryFields[epicNameFieldId];
            const retry = await jira.post('/issue', { fields: retryFields });
            const epicKey = retry.data && retry.data.key ? retry.data.key : '(clé inconnue)';
            epicMap.set(targetNorm, epicKey);
            report.epicsCreated.push({ key: epicKey, summary: target });
            report.warnings.push(
              `[WARNING] Epic "${target}" créé sans champ Epic Name (non configurable sur l'écran).`,
            );
            continue;
          } catch (retryError) {
            report.apiErrors.push({
              scope: `create epic ${target}`,
              message: formatAxiosError(retryError),
            });
            continue;
          }
        }
      }

      report.apiErrors.push({
        scope: `create epic ${target}`,
        message: formatAxiosError(error),
      });
    }
  }

  return epicMap;
}

function buildIssuePayload(input) {
  const {
    feature,
    projectKey,
    issueTypeName,
    priorityName,
    epicKey,
  } = input;

  const lines = [
    `Ticket généré automatiquement depuis l'audit code/Jira du projet ${projectKey}.`,
    `Fonctionnalité détectée dans le code : ${feature.summary}.`,
    `Statut cible demandé : ${feature.targetStatus === 'done' ? 'Terminé(e)' : 'À faire'}.`,
    ...feature.descriptionLines,
  ];
  if (Array.isArray(feature.evidence) && feature.evidence.length > 0) {
    lines.push('Preuves code:');
    for (const ev of feature.evidence.slice(0, 8)) {
      lines.push(`- ${ev.file}:${ev.line} -> ${ev.excerpt}`);
    }
  }

  const fields = {
    project: { key: projectKey },
    summary: feature.summary,
    issuetype: { name: issueTypeName },
    priority: { name: priorityName },
    description: createAdfDescription(lines),
  };
  if (epicKey) {
    fields.parent = { key: epicKey };
  }
  return { fields };
}

async function createAndTransitionIssue(context) {
  const {
    jira,
    payload,
    feature,
    epicKey,
    report,
  } = context;

  let createResponse = null;
  try {
    createResponse = await jira.post('/issue', payload);
  } catch (error) {
    report.apiErrors.push({
      scope: `create issue ${feature.summary}`,
      message: formatAxiosError(error),
    });
    return;
  }

  const issueKey = createResponse.data && createResponse.data.key ? createResponse.data.key : '(clé inconnue)';
  report.createdTickets.push({
    key: issueKey,
    summary: feature.summary,
    epic: epicKey || 'Aucun',
  });

  if (issueKey === '(clé inconnue)') {
    report.warnings.push(`[WARNING] ${feature.summary}: clé Jira absente, transition manuelle requise.`);
    return;
  }

  if (!feature.targetStatus) {
    return;
  }

  try {
    const currentIssue = await jira.get(`/issue/${encodeURIComponent(issueKey)}`, {
      params: { fields: 'status' },
    });
    const currentStatusName =
      currentIssue.data &&
      currentIssue.data.fields &&
      currentIssue.data.fields.status &&
      currentIssue.data.fields.status.name
        ? currentIssue.data.fields.status.name
        : '';
    report.detectedStatuses.add(currentStatusName);

    const desiredBucket = feature.targetStatus;
    const alreadyDone =
      desiredBucket === 'done' &&
      (normalizeText(currentStatusName).includes('termine') ||
        normalizeText(currentStatusName) === 'done');
    const alreadyTodo =
      desiredBucket === 'todo' &&
      (normalizeText(currentStatusName).includes('a faire') ||
        normalizeText(currentStatusName) === 'to do');
    if (alreadyDone || alreadyTodo) {
      return;
    }

    const transitionsRes = await jira.get(`/issue/${encodeURIComponent(issueKey)}/transitions`);
    const transitions = Array.isArray(transitionsRes.data && transitionsRes.data.transitions)
      ? transitionsRes.data.transitions
      : [];

    for (const transition of transitions) {
      const toName = transition && transition.to && transition.to.name ? transition.to.name : '';
      if (toName) {
        report.detectedStatuses.add(toName);
      }
    }

    const transition = chooseStatusTransition(transitions, desiredBucket);
    if (!transition) {
      report.warnings.push(
        `[WARNING] ${issueKey}: aucune transition vers ${
          desiredBucket === 'done' ? 'Terminé(e)/Done' : 'À faire/To Do'
        }, transition manuelle à faire.`,
      );
      return;
    }

    await jira.post(`/issue/${encodeURIComponent(issueKey)}/transitions`, {
      transition: { id: transition.id },
    });
    report.transitionedTickets.push({
      key: issueKey,
      to: transition.to && transition.to.name ? transition.to.name : '(inconnu)',
    });
  } catch (error) {
    report.apiErrors.push({
      scope: `transition issue ${issueKey}`,
      message: formatAxiosError(error),
    });
  }
}

async function main() {
  const env = getEnvOrFail();
  const jira = buildJiraClient(env);
  const rootDir = process.cwd();

  const report = {
    modulesAnalyzed: [],
    jiraIssuesLoaded: 0,
    jiraIssues: [],
    epicsFound: [],
    epicsCreated: [],
    featuresDetected: [],
    existingEquivalentTickets: [],
    createdTickets: [],
    transitionedTickets: [],
    skippedEquivalent: [],
    notCreated: [],
    apiErrors: [],
    warnings: [],
    detectedStatuses: new Set(),
  };

  console.log('=== PHASE 1 — Lecture Jira ===');
  let jiraIssues = [];
  try {
    jiraIssues = await fetchAllIssuesByJql(
      jira,
      `project = "${env.projectKey}" ORDER BY key ASC`,
      ['summary', 'issuetype', 'status', 'parent', 'labels'],
    );
    report.jiraIssuesLoaded = jiraIssues.length;
    report.jiraIssues = jiraIssues.map((issue) => ({
      key: issue.key,
      summary: issue.fields && issue.fields.summary ? issue.fields.summary : '',
      type: issue.fields && issue.fields.issuetype ? issue.fields.issuetype.name : '',
      status: issue.fields && issue.fields.status ? issue.fields.status.name : '',
      parent: issue.fields && issue.fields.parent ? issue.fields.parent.key : '',
      labels: issue.fields && Array.isArray(issue.fields.labels) ? issue.fields.labels : [],
    }));
    console.log(`Tickets Jira chargés: ${report.jiraIssuesLoaded}`);
  } catch (error) {
    report.apiErrors.push({ scope: 'read jira issues', message: formatAxiosError(error) });
    console.log('Lecture Jira échouée, arrêt.');
    printReport(report);
    process.exit(1);
  }

  console.log('\n=== PHASE 2 — Lecture code local ===');
  const { moduleReports, corpus } = readLocalModules(rootDir);
  report.modulesAnalyzed = moduleReports.map((mod) => ({
    module: mod.module,
    exists: mod.exists,
    fileCount: mod.exists
      ? corpus.filter((doc) => normalizeText(doc.relative).startsWith(normalizeText(mod.module))).length
      : 0,
  }));
  console.log(`Modules demandés analysés: ${moduleReports.length}`);
  console.log(`Fichiers texte indexés: ${corpus.length}`);

  console.log('\n=== PHASE 3 — Détection fonctionnalités ===');
  for (const feature of FEATURE_SPECS) {
    const detection = featureMatchEvidence(feature, corpus);
    report.featuresDetected.push({
      id: feature.id,
      summary: feature.summary,
      implemented: detection.implemented,
      evidence: detection.evidences.slice(0, 5),
    });
  }
  const implementedCount = report.featuresDetected.filter((item) => item.implemented).length;
  console.log(`Fonctionnalités implémentées détectées: ${implementedCount}/${FEATURE_SPECS.length}`);

  console.log('\n=== PHASE 4 — Comparaison Jira vs code ===');
  const jiraIssueTypes = await fetchProjectIssueTypes(jira, env.projectKey).catch((error) => {
    report.apiErrors.push({ scope: 'fetch issue types', message: formatAxiosError(error) });
    return [];
  });
  const jiraPriorities = await fetchPriorities(jira).catch((error) => {
    report.apiErrors.push({ scope: 'fetch priorities', message: formatAxiosError(error) });
    return [];
  });
  const fieldIds = await fetchFieldIds(jira).catch((error) => {
    report.apiErrors.push({ scope: 'fetch field ids', message: formatAxiosError(error) });
    return { epicLinkFieldId: null, epicNameFieldId: null };
  });

  const epicMap = await ensureTargetEpics({
    jira,
    projectKey: env.projectKey,
    issueTypes: jiraIssueTypes,
    epicNameFieldId: fieldIds.epicNameFieldId,
    jiraIssues,
    report,
  });

  const candidatesToCreate = [];
  const existingBySummaryNorm = new Map();
  for (const issue of jiraIssues) {
    const summary = issue.fields && issue.fields.summary ? issue.fields.summary : '';
    existingBySummaryNorm.set(normalizeText(summary), issue.key);
  }

  for (const feature of report.featuresDetected) {
    if (!feature.implemented) {
      report.notCreated.push({
        summary: feature.summary,
        reason: 'fonctionnalité non détectée dans le code',
      });
      continue;
    }

    const fullSpec = FEATURE_SPECS.find((item) => item.id === feature.id);
    if (!fullSpec) {
      continue;
    }
    fullSpec.evidence = feature.evidence;

    const existingEquivalent = findEquivalentIssue(fullSpec, jiraIssues);
    if (existingEquivalent) {
      const issueSummary =
        existingEquivalent.fields && existingEquivalent.fields.summary
          ? existingEquivalent.fields.summary
          : '(summary inconnu)';
      report.skippedEquivalent.push({
        summary: fullSpec.summary,
        reason: `équivalent détecté: ${existingEquivalent.key} | ${issueSummary}`,
      });
      report.existingEquivalentTickets.push(existingEquivalent.key);
      continue;
    }

    // Garde-fou explicite pour le lot COV6-208..252: ne jamais recréer ce bloc.
    const isProtectedFeature = FEATURE_SPECS.some(
      (spec) =>
        spec.summary === fullSpec.summary &&
        [
          '[BACKEND] Implémentation JwtStrategy',
          '[BACKEND] Création JwtAuthGuard',
          '[BACKEND] Protection route GET /auth/profile',
          '[BACKEND] Extraction utilisateur depuis JWT',
          '[BACKEND] Rate limiting login anti brute-force',
          '[BACKEND] Validation variables env JWT',
          '[FRONTEND] Gestion état authentification utilisateur',
          '[BACKEND] Création PaymentIntent Stripe',
          '[BACKEND] Implémentation webhook Stripe',
          '[BACKEND] Traitement payment_intent.succeeded',
          '[BACKEND] Finalisation paiement PaymentOrchestrator',
          '[BACKEND] Gestion idempotence paiement',
          '[BACKEND] Endpoint confirmPayment fallback sync',
          '[FRONTEND] Parcours paiement utilisateur',
          '[BACKEND] Création entité Trip',
          '[BACKEND] API création trajet',
          '[BACKEND] Validation données trajet',
          '[FRONTEND] Formulaire création trajet',
          '[BACKEND] Recherche trajets disponibles',
          '[FRONTEND] Recherche et affichage trajets',
          '[BACKEND] Création entité Reservation',
          '[BACKEND] Implémentation SeatHold',
          '[BACKEND] Vérification disponibilité places',
          '[BACKEND] Gestion expiration réservation',
          '[BACKEND] Transactions Prisma atomicité',
          '[BACKEND] Gestion concurrence retry P2034',
          '[FRONTEND] Réserver un trajet',
          '[FRONTEND] Création dashboard utilisateur',
          '[FRONTEND] Affichage trajets utilisateur',
          '[FRONTEND] Affichage réservations',
          '[FRONTEND] Implémentation polling dashboard',
          '[FRONTEND] Gestion backoff pour éviter 429',
          '[FRONTEND] Gestion états paiement UI',
          '[FRONTEND] Fix boucle refresh dashboard',
          '[BACKEND] Mise en place rate limiting Throttler',
          '[BACKEND] Validation DTO class-validator',
          '[BACKEND] Validation variables env Joi',
          '[BACKEND] Sécurisation headers Helmet CSP',
          '[BACKEND] Gestion CSRF cookie',
          '[INFRA] Setup Docker Postgres',
          '[INFRA] Script setup.ps1 automatisé',
          '[TEST] Tests frontend Vitest',
          '[ADMIN] Panel admin complet',
          '[PERF] Optimisation requêtes DB',
          '[FEATURE] Messagerie temps réel avancée',
        ].includes(spec.summary),
    );

    if (isProtectedFeature) {
      report.notCreated.push({
        summary: fullSpec.summary,
        reason: 'feature verrouillée (lot COV6-208 à COV6-252, non recréable)',
      });
      continue;
    }

    if (existingBySummaryNorm.has(normalizeText(fullSpec.summary))) {
      report.skippedEquivalent.push({
        summary: fullSpec.summary,
        reason: `summary déjà existant (${existingBySummaryNorm.get(normalizeText(fullSpec.summary))})`,
      });
      continue;
    }

    candidatesToCreate.push(fullSpec);
  }

  console.log(`Tickets candidats à la création: ${candidatesToCreate.length}`);

  console.log('\n=== PHASE 5 — Création Jira ===');
  for (const feature of candidatesToCreate) {
    const issueTypeName = resolveIssueTypeName(feature.type, jiraIssueTypes);
    const priorityName = resolvePriorityName(feature.priority, jiraPriorities);
    const epicKey = feature.epicName ? epicMap.get(normalizeText(feature.epicName)) || null : null;

    if (feature.epicName && !epicKey) {
      report.warnings.push(
        `[WARNING] ${feature.summary}: Epic "${feature.epicName}" introuvable, création sans Epic.`,
      );
    }

    const payload = buildIssuePayload({
      feature,
      projectKey: env.projectKey,
      issueTypeName,
      priorityName,
      epicKey,
    });

    await createAndTransitionIssue({
      jira,
      payload,
      feature,
      epicKey,
      report,
    });
  }

  console.log('\n=== PHASE 6 — Rapport final ===');
  printReport(report);
}

function printReport(report) {
  const sortedStatuses = Array.from(report.detectedStatuses).filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));

  console.log('\n--- Modules analysés ---');
  for (const mod of report.modulesAnalyzed) {
    console.log(`- ${mod.module} | ${mod.exists ? 'OK' : 'MISSING'} | files: ${mod.fileCount}`);
  }

  console.log('\n--- Tickets Jira existants détectés ---');
  console.log(`- Total chargés: ${report.jiraIssuesLoaded}`);
  console.log(`- Équivalents détectés: ${report.skippedEquivalent.length}`);
  if (report.skippedEquivalent.length > 0) {
    for (const item of report.skippedEquivalent) {
      console.log(`- ${item.summary} -> ${item.reason}`);
    }
  }

  console.log('\n--- Epics ---');
  console.log(`- Epics trouvés: ${report.epicsFound.length}`);
  for (const epic of report.epicsFound) {
    console.log(`- ${epic.key} | ${epic.summary}`);
  }
  console.log(`- Epics créés: ${report.epicsCreated.length}`);
  for (const epic of report.epicsCreated) {
    console.log(`- ${epic.key} | ${epic.summary}`);
  }

  console.log('\n--- Tickets créés ---');
  console.log(`- Total créés: ${report.createdTickets.length}`);
  if (report.createdTickets.length === 0) {
    console.log('- Aucun');
  } else {
    for (const issue of report.createdTickets) {
      console.log(`- ${issue.key} | ${issue.summary} | Epic: ${issue.epic}`);
    }
  }

  console.log('\n--- Tickets transitionnés ---');
  console.log(`- Total transitionnés: ${report.transitionedTickets.length}`);
  if (report.transitionedTickets.length === 0) {
    console.log('- Aucun');
  } else {
    for (const item of report.transitionedTickets) {
      console.log(`- ${item.key} -> ${item.to}`);
    }
  }

  console.log('\n--- Tickets ignorés car équivalents déjà présents ---');
  console.log(`- Total ignorés: ${report.skippedEquivalent.length}`);
  if (report.skippedEquivalent.length === 0) {
    console.log('- Aucun');
  }

  console.log('\n--- Tickets non créés avec raison ---');
  console.log(`- Total non créés: ${report.notCreated.length}`);
  if (report.notCreated.length === 0) {
    console.log('- Aucun');
  } else {
    for (const item of report.notCreated) {
      console.log(`- ${item.summary} -> ${item.reason}`);
    }
  }

  console.log('\n--- Statuts détectés ---');
  if (sortedStatuses.length === 0) {
    console.log('- Aucun');
  } else {
    for (const status of sortedStatuses) {
      console.log(`- ${status}`);
    }
  }

  console.log('\n--- Erreurs API éventuelles ---');
  console.log(`- Total erreurs API: ${report.apiErrors.length}`);
  if (report.apiErrors.length === 0) {
    console.log('- Aucune');
  } else {
    for (const err of report.apiErrors) {
      console.log(`- ${err.scope} -> ${err.message}`);
    }
  }

  console.log('\n--- Warnings éventuels ---');
  console.log(`- Total warnings: ${report.warnings.length}`);
  if (report.warnings.length === 0) {
    console.log('- Aucun');
  } else {
    for (const warning of report.warnings) {
      console.log(`- ${warning}`);
    }
  }
}

main().catch((error) => {
  console.error(`Erreur fatale: ${formatAxiosError(error)}`);
  process.exit(1);
});
