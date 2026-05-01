#!/usr/bin/env node
'use strict';

require('dotenv').config();
const axios = require('axios');

const REQUIRED_ENV = ['JIRA_EMAIL', 'JIRA_TOKEN', 'JIRA_BASE_URL', 'JIRA_PROJECT_KEY'];

const EPIC_NAMES = [
  'Authentification & Sécurité',
  'Paiement en ligne',
  'Gestion des trajets',
  'Réservations & notifications',
  'Frontend & Dashboard',
  'Infrastructure & Qualité',
];

const TARGET_STATUS_DEFAULT = 'To Do';

const TICKETS_TO_CREATE = [
  {
    epicName: 'Authentification & Sécurité',
    type: 'Task',
    summary: '[BACKEND] Implémentation JwtStrategy',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Authentification & Sécurité',
    type: 'Task',
    summary: '[BACKEND] Création JwtAuthGuard',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Authentification & Sécurité',
    type: 'Task',
    summary: '[BACKEND] Protection route GET /auth/profile',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Authentification & Sécurité',
    type: 'Task',
    summary: '[BACKEND] Extraction utilisateur depuis JWT',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Authentification & Sécurité',
    type: 'Task',
    summary: '[BACKEND] Rate limiting login anti brute-force',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Authentification & Sécurité',
    type: 'Task',
    summary: '[BACKEND] Validation variables env JWT',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Authentification & Sécurité',
    type: 'Story',
    summary: '[FRONTEND] Gestion état authentification utilisateur',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Task',
    summary: '[BACKEND] Création PaymentIntent Stripe',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Task',
    summary: '[BACKEND] Implémentation webhook Stripe',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Task',
    summary: '[BACKEND] Traitement payment_intent.succeeded',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Task',
    summary: '[BACKEND] Finalisation paiement PaymentOrchestrator',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Task',
    summary: '[BACKEND] Gestion idempotence paiement',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Task',
    summary: '[BACKEND] Endpoint confirmPayment fallback sync',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Paiement en ligne',
    type: 'Story',
    summary: '[FRONTEND] Parcours paiement utilisateur',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Gestion des trajets',
    type: 'Task',
    summary: '[BACKEND] Création entité Trip',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Gestion des trajets',
    type: 'Task',
    summary: '[BACKEND] API création trajet',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Gestion des trajets',
    type: 'Task',
    summary: '[BACKEND] Validation données trajet',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Gestion des trajets',
    type: 'Story',
    summary: '[FRONTEND] Formulaire création trajet',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Gestion des trajets',
    type: 'Task',
    summary: '[BACKEND] Recherche trajets disponibles',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Gestion des trajets',
    type: 'Story',
    summary: '[FRONTEND] Recherche et affichage trajets',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Task',
    summary: '[BACKEND] Création entité Reservation',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Task',
    summary: '[BACKEND] Implémentation SeatHold',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Task',
    summary: '[BACKEND] Vérification disponibilité places',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Task',
    summary: '[BACKEND] Gestion expiration réservation',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Task',
    summary: '[BACKEND] Transactions Prisma atomicité',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Task',
    summary: '[BACKEND] Gestion concurrence retry P2034',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Réservations & notifications',
    type: 'Story',
    summary: '[FRONTEND] Réserver un trajet',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Task',
    summary: '[FRONTEND] Création dashboard utilisateur',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Task',
    summary: '[FRONTEND] Affichage trajets utilisateur',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Task',
    summary: '[FRONTEND] Affichage réservations',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Task',
    summary: '[FRONTEND] Implémentation polling dashboard',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Task',
    summary: '[FRONTEND] Gestion backoff pour éviter 429',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Task',
    summary: '[FRONTEND] Gestion états paiement UI',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Frontend & Dashboard',
    type: 'Bug',
    summary: '[FRONTEND] Fix boucle refresh dashboard',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[BACKEND] Mise en place rate limiting Throttler',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[BACKEND] Validation DTO class-validator',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[BACKEND] Validation variables env Joi',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[BACKEND] Sécurisation headers Helmet CSP',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[BACKEND] Gestion CSRF cookie',
    priority: 'High',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[INFRA] Setup Docker Postgres',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[INFRA] Script setup.ps1 automatisé',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: 'Infrastructure & Qualité',
    type: 'Task',
    summary: '[TEST] Tests frontend Vitest',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: null,
    type: 'Story',
    summary: '[ADMIN] Panel admin complet',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: null,
    type: 'Story',
    summary: '[PERF] Optimisation requêtes DB',
    priority: 'Medium',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
  {
    epicName: null,
    type: 'Story',
    summary: '[FEATURE] Messagerie temps réel avancée',
    priority: 'Low',
    targetStatus: TARGET_STATUS_DEFAULT,
  },
];

function normalizeText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function createAdfDescription(ticket, projectKey) {
  const lines = [
    `Ticket généré automatiquement pour compléter le backlog du projet ${projectKey}.`,
    `Epic cible: ${ticket.epicName || 'Aucun (backlog futur)'}.`,
    `Type: ${ticket.type}.`,
    `Priorité cible: ${ticket.priority}.`,
    `Statut cible: ${ticket.targetStatus}.`,
    'Transition éventuelle à confirmer selon le workflow Jira.',
  ];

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
    console.error('Variables d’environnement manquantes:', missing.join(', '));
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
  const basicToken = Buffer.from(`${config.email}:${config.token}`).toString('base64');
  return axios.create({
    baseURL: `${config.baseUrl}/rest/api/3`,
    timeout: 30000,
    headers: {
      Authorization: `Basic ${basicToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });
}

async function searchWithFallback(jira, params) {
  try {
    const response = await jira.get('/search/jql', { params });
    return response.data;
  } catch (error) {
    const status = error.response ? error.response.status : null;
    if (status && status !== 400 && status !== 404 && status !== 405) {
      throw error;
    }
  }

  const fallbackResponse = await jira.get('/search', { params });
  return fallbackResponse.data;
}

async function fetchAllIssuesByJql(jira, jql, fields) {
  const issues = [];
  let startAt = 0;
  const maxResults = 100;

  while (true) {
    const payload = await searchWithFallback(jira, {
      jql,
      startAt,
      maxResults,
      fields: fields.join(','),
    });

    const chunk = Array.isArray(payload.issues) ? payload.issues : [];
    issues.push(...chunk);

    const total = Number(payload.total || 0);
    startAt += chunk.length;
    if (chunk.length === 0 || startAt >= total) {
      break;
    }
  }

  return issues;
}

async function fetchEpicLinkFieldId(jira) {
  const response = await jira.get('/field');
  const fields = Array.isArray(response.data) ? response.data : [];

  const epicLinkField = fields.find((field) => {
    const fieldName = normalizeText(field.name);
    const schemaCustom = normalizeText(field.schema && field.schema.custom);
    return fieldName === 'epic link' || schemaCustom.includes('gh-epic-link');
  });

  return epicLinkField ? epicLinkField.id : null;
}

async function fetchProjectIssueTypes(jira, projectKey) {
  try {
    const response = await jira.get(`/project/${encodeURIComponent(projectKey)}`);
    const issueTypes = Array.isArray(response.data && response.data.issueTypes) ? response.data.issueTypes : [];
    return issueTypes.map((item) => item.name).filter(Boolean);
  } catch (error) {
    return [];
  }
}

async function fetchPriorities(jira) {
  try {
    const response = await jira.get('/priority');
    const priorities = Array.isArray(response.data) ? response.data : [];
    return priorities.map((item) => item.name).filter(Boolean);
  } catch (error) {
    return [];
  }
}

function resolveIssueTypeName(requestedType, availableIssueTypes) {
  if (!Array.isArray(availableIssueTypes) || availableIssueTypes.length === 0) {
    return requestedType;
  }

  const availableMap = new Map(availableIssueTypes.map((name) => [normalizeText(name), name]));
  if (availableMap.has(normalizeText(requestedType))) {
    return availableMap.get(normalizeText(requestedType));
  }

  const aliases = {
    task: ['Task', 'Tâche', 'Tache'],
    story: ['Story', 'User Story'],
    bug: ['Bug', 'Anomalie'],
  };

  const aliasList = aliases[normalizeText(requestedType)] || [];
  for (const alias of aliasList) {
    const match = availableMap.get(normalizeText(alias));
    if (match) {
      return match;
    }
  }

  return requestedType;
}

function resolvePriorityName(requestedPriority, availablePriorities) {
  if (!Array.isArray(availablePriorities) || availablePriorities.length === 0) {
    return requestedPriority;
  }

  const availableMap = new Map(availablePriorities.map((name) => [normalizeText(name), name]));
  if (availableMap.has(normalizeText(requestedPriority))) {
    return availableMap.get(normalizeText(requestedPriority));
  }

  const aliases = {
    high: ['Highest', 'High', 'Élevée', 'Haute'],
    medium: ['Medium', 'Moyenne'],
    low: ['Low', 'Faible'],
  };

  const aliasList = aliases[normalizeText(requestedPriority)] || [];
  for (const alias of aliasList) {
    const match = availableMap.get(normalizeText(alias));
    if (match) {
      return match;
    }
  }

  return requestedPriority;
}

function buildIssueFields(ticket, projectKey, epicKey, epicLinkFieldId, linkMode, resolvedType, resolvedPriority) {
  const fields = {
    project: { key: projectKey },
    summary: ticket.summary,
    issuetype: { name: resolvedType },
    description: createAdfDescription(ticket, projectKey),
    priority: { name: resolvedPriority },
  };

  if (epicKey && linkMode === 'epicLink' && epicLinkFieldId) {
    fields[epicLinkFieldId] = epicKey;
  }

  if (epicKey && linkMode === 'parent') {
    fields.parent = { key: epicKey };
  }

  return fields;
}

function extractFieldErrors(error) {
  const data = error.response && error.response.data ? error.response.data : null;
  if (!data || !data.errors || typeof data.errors !== 'object') {
    return {};
  }
  return data.errors;
}

async function createIssueWithFallbacks(context) {
  const {
    jira,
    ticket,
    projectKey,
    epicKey,
    epicLinkFieldId,
    resolvedType,
    resolvedPriority,
    warnings,
  } = context;

  const linkModes = [];
  if (epicKey && epicLinkFieldId) {
    linkModes.push('epicLink');
  } else if (epicKey) {
    linkModes.push('parent');
  } else {
    linkModes.push('none');
  }

  if (epicKey && epicLinkFieldId) {
    linkModes.push('parent');
  }
  linkModes.push('none');

  const seenModes = new Set();

  for (const linkMode of linkModes) {
    if (seenModes.has(linkMode)) {
      continue;
    }
    seenModes.add(linkMode);

    const fields = buildIssueFields(
      ticket,
      projectKey,
      epicKey,
      epicLinkFieldId,
      linkMode,
      resolvedType,
      resolvedPriority,
    );

    try {
      const response = await jira.post('/issue', { fields });
      if (epicKey && linkMode === 'none') {
        warnings.push(`[WARNING] ${ticket.summary}: Epic introuvable/liaison impossible, ticket créé sans Epic.`);
      }
      if (epicKey && linkMode === 'parent' && epicLinkFieldId) {
        warnings.push(
          `[WARNING] ${ticket.summary}: liaison Epic via parent utilisée (Epic Link indisponible pour ce type).`,
        );
      }
      return response.data;
    } catch (error) {
      const fieldErrors = extractFieldErrors(error);
      const hasEpicFieldError = epicLinkFieldId && Object.prototype.hasOwnProperty.call(fieldErrors, epicLinkFieldId);
      const hasParentFieldError = Object.prototype.hasOwnProperty.call(fieldErrors, 'parent');
      const hasPriorityFieldError = Object.prototype.hasOwnProperty.call(fieldErrors, 'priority');

      if (hasPriorityFieldError && fields.priority) {
        delete fields.priority;
        try {
          const retryResponse = await jira.post('/issue', { fields });
          warnings.push(`[WARNING] ${ticket.summary}: priorité non appliquée (valeur non disponible sur le projet).`);
          if (epicKey && linkMode === 'none') {
            warnings.push(`[WARNING] ${ticket.summary}: ticket créé sans Epic (liaison impossible).`);
          }
          return retryResponse.data;
        } catch (retryError) {
          error = retryError;
        }
      }

      const shouldTryAnotherMode =
        (linkMode === 'epicLink' && hasEpicFieldError) || (linkMode === 'parent' && hasParentFieldError);
      if (shouldTryAnotherMode) {
        continue;
      }

      throw error;
    }
  }

  throw new Error(`Impossible de créer le ticket ${ticket.summary} avec les stratégies Epic disponibles.`);
}

async function transitionIssueIfNeeded(jira, issueKey, targetStatus, warnings) {
  if (!targetStatus) {
    return;
  }

  const issueResponse = await jira.get(`/issue/${encodeURIComponent(issueKey)}`, {
    params: { fields: 'status' },
  });
  const currentStatus = issueResponse.data && issueResponse.data.fields && issueResponse.data.fields.status;
  const currentStatusName = currentStatus && currentStatus.name ? currentStatus.name : '';

  if (normalizeText(currentStatusName) === normalizeText(targetStatus)) {
    return;
  }

  const transitionsResponse = await jira.get(`/issue/${encodeURIComponent(issueKey)}/transitions`);
  const transitions = Array.isArray(transitionsResponse.data && transitionsResponse.data.transitions)
    ? transitionsResponse.data.transitions
    : [];

  const transition = transitions.find((item) => normalizeText(item.name) === normalizeText(targetStatus));
  if (!transition) {
    warnings.push(
      `[WARNING] ${issueKey}: statut cible "${targetStatus}" non trouvé, transition à faire manuellement.`,
    );
    return;
  }

  try {
    await jira.post(`/issue/${encodeURIComponent(issueKey)}/transitions`, {
      transition: { id: transition.id },
    });
  } catch (error) {
    warnings.push(
      `[WARNING] ${issueKey}: transition vers "${targetStatus}" bloquée, transition à faire manuellement.`,
    );
  }
}

async function main() {
  const env = getEnvOrFail();
  const jira = buildJiraClient(env);

  const createdIssues = [];
  const skippedIssues = [];
  const apiErrors = [];
  const warnings = [];

  console.log(`Connexion à Jira Cloud: ${env.baseUrl}`);
  console.log(`Projet cible: ${env.projectKey}`);

  const existingIssues = await fetchAllIssuesByJql(jira, `project = "${env.projectKey}"`, ['summary']);
  const existingSummaryMap = new Map();
  for (const issue of existingIssues) {
    const summary = issue && issue.fields ? issue.fields.summary : '';
    existingSummaryMap.set(normalizeText(summary), issue.key);
  }

  const epicIssues = await fetchAllIssuesByJql(
    jira,
    `project = "${env.projectKey}" AND issuetype = Epic`,
    ['summary'],
  );
  const epicMap = new Map();
  for (const issue of epicIssues) {
    const summary = issue && issue.fields ? issue.fields.summary : '';
    epicMap.set(normalizeText(summary), issue.key);
  }

  for (const epicName of EPIC_NAMES) {
    if (!epicMap.has(normalizeText(epicName))) {
      warnings.push(`[WARNING] Epic introuvable: "${epicName}". Les tickets associés seront créés sans Epic.`);
    }
  }

  let epicLinkFieldId = null;
  try {
    epicLinkFieldId = await fetchEpicLinkFieldId(jira);
  } catch (error) {
    warnings.push('[WARNING] Impossible de détecter le champ Epic Link. Tentative via parent puis sans Epic.');
  }

  const availableIssueTypes = await fetchProjectIssueTypes(jira, env.projectKey);
  const availablePriorities = await fetchPriorities(jira);

  const requestedSummaries = new Set();

  for (const ticket of TICKETS_TO_CREATE) {
    const normalizedSummary = normalizeText(ticket.summary);

    if (requestedSummaries.has(normalizedSummary)) {
      skippedIssues.push({
        summary: ticket.summary,
        reason: 'doublon dans la liste locale',
      });
      continue;
    }
    requestedSummaries.add(normalizedSummary);

    if (existingSummaryMap.has(normalizedSummary)) {
      skippedIssues.push({
        summary: ticket.summary,
        reason: `déjà existant (${existingSummaryMap.get(normalizedSummary)})`,
      });
      continue;
    }

    const epicKey = ticket.epicName ? epicMap.get(normalizeText(ticket.epicName)) || null : null;
    if (ticket.epicName && !epicKey) {
      warnings.push(`[WARNING] ${ticket.summary}: Epic "${ticket.epicName}" introuvable, création sans Epic.`);
    }

    const resolvedType = resolveIssueTypeName(ticket.type, availableIssueTypes);
    const resolvedPriority = resolvePriorityName(ticket.priority, availablePriorities);

    try {
      const createResponse = await createIssueWithFallbacks({
        jira,
        ticket,
        projectKey: env.projectKey,
        epicKey,
        epicLinkFieldId,
        resolvedType,
        resolvedPriority,
        warnings,
      });

      const issueKey = createResponse && createResponse.key ? createResponse.key : '(clé inconnue)';
      createdIssues.push({
        key: issueKey,
        summary: ticket.summary,
        epic: epicKey || 'Aucun',
      });
      existingSummaryMap.set(normalizedSummary, issueKey);

      if (issueKey !== '(clé inconnue)') {
        try {
          await transitionIssueIfNeeded(jira, issueKey, ticket.targetStatus, warnings);
        } catch (transitionError) {
          warnings.push(
            `[WARNING] ${issueKey}: erreur de transition "${ticket.targetStatus}", transition à faire manuellement.`,
          );
        }
      } else {
        warnings.push(
          `[WARNING] ${ticket.summary}: clé Jira absente après création, transition à faire manuellement.`,
        );
      }
    } catch (error) {
      apiErrors.push({
        summary: ticket.summary,
        message: formatAxiosError(error),
      });
    }
  }

  console.log('\n=== Résultat Jira ===');

  console.log(`\nTickets créés (${createdIssues.length}):`);
  if (createdIssues.length === 0) {
    console.log('- Aucun');
  } else {
    for (const issue of createdIssues) {
      console.log(`- ${issue.key} | ${issue.summary} | Epic: ${issue.epic}`);
    }
  }

  console.log(`\nTickets ignorés car déjà existants (${skippedIssues.length}):`);
  if (skippedIssues.length === 0) {
    console.log('- Aucun');
  } else {
    for (const issue of skippedIssues) {
      console.log(`- ${issue.summary} (${issue.reason})`);
    }
  }

  console.log(`\nErreurs API (${apiErrors.length}):`);
  if (apiErrors.length === 0) {
    console.log('- Aucune');
  } else {
    for (const error of apiErrors) {
      console.log(`- ${error.summary} -> ${error.message}`);
    }
  }

  if (warnings.length > 0) {
    console.log(`\nWarnings (${warnings.length}):`);
    for (const warning of warnings) {
      console.log(`- ${warning}`);
    }
  }
}

main().catch((error) => {
  console.error('Erreur fatale:', formatAxiosError(error));
  process.exit(1);
});
