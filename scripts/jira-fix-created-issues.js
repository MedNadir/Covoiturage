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

const TICKET_SPECS = [
  { summary: '[BACKEND] Implémentation JwtStrategy', epicName: 'Authentification & Sécurité', statusTarget: 'done' },
  { summary: '[BACKEND] Création JwtAuthGuard', epicName: 'Authentification & Sécurité', statusTarget: 'done' },
  {
    summary: '[BACKEND] Protection route GET /auth/profile',
    epicName: 'Authentification & Sécurité',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Extraction utilisateur depuis JWT',
    epicName: 'Authentification & Sécurité',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Rate limiting login anti brute-force',
    epicName: 'Authentification & Sécurité',
    statusTarget: 'done',
  },
  { summary: '[BACKEND] Validation variables env JWT', epicName: 'Authentification & Sécurité', statusTarget: 'done' },
  {
    summary: '[FRONTEND] Gestion état authentification utilisateur',
    epicName: 'Authentification & Sécurité',
    statusTarget: 'done',
  },
  { summary: '[BACKEND] Création PaymentIntent Stripe', epicName: 'Paiement en ligne', statusTarget: 'done' },
  { summary: '[BACKEND] Implémentation webhook Stripe', epicName: 'Paiement en ligne', statusTarget: 'done' },
  { summary: '[BACKEND] Traitement payment_intent.succeeded', epicName: 'Paiement en ligne', statusTarget: 'done' },
  {
    summary: '[BACKEND] Finalisation paiement PaymentOrchestrator',
    epicName: 'Paiement en ligne',
    statusTarget: 'done',
  },
  { summary: '[BACKEND] Gestion idempotence paiement', epicName: 'Paiement en ligne', statusTarget: 'done' },
  {
    summary: '[BACKEND] Endpoint confirmPayment fallback sync',
    epicName: 'Paiement en ligne',
    statusTarget: 'done',
  },
  { summary: '[FRONTEND] Parcours paiement utilisateur', epicName: 'Paiement en ligne', statusTarget: 'done' },
  { summary: '[BACKEND] Création entité Trip', epicName: 'Gestion des trajets', statusTarget: 'done' },
  { summary: '[BACKEND] API création trajet', epicName: 'Gestion des trajets', statusTarget: 'done' },
  { summary: '[BACKEND] Validation données trajet', epicName: 'Gestion des trajets', statusTarget: 'done' },
  { summary: '[FRONTEND] Formulaire création trajet', epicName: 'Gestion des trajets', statusTarget: 'done' },
  { summary: '[BACKEND] Recherche trajets disponibles', epicName: 'Gestion des trajets', statusTarget: 'done' },
  {
    summary: '[FRONTEND] Recherche et affichage trajets',
    epicName: 'Gestion des trajets',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Création entité Reservation',
    epicName: 'Réservations & notifications',
    statusTarget: 'done',
  },
  { summary: '[BACKEND] Implémentation SeatHold', epicName: 'Réservations & notifications', statusTarget: 'done' },
  {
    summary: '[BACKEND] Vérification disponibilité places',
    epicName: 'Réservations & notifications',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Gestion expiration réservation',
    epicName: 'Réservations & notifications',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Transactions Prisma atomicité',
    epicName: 'Réservations & notifications',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Gestion concurrence retry P2034',
    epicName: 'Réservations & notifications',
    statusTarget: 'done',
  },
  { summary: '[FRONTEND] Réserver un trajet', epicName: 'Réservations & notifications', statusTarget: 'done' },
  { summary: '[FRONTEND] Création dashboard utilisateur', epicName: 'Frontend & Dashboard', statusTarget: 'done' },
  { summary: '[FRONTEND] Affichage trajets utilisateur', epicName: 'Frontend & Dashboard', statusTarget: 'done' },
  { summary: '[FRONTEND] Affichage réservations', epicName: 'Frontend & Dashboard', statusTarget: 'done' },
  {
    summary: '[FRONTEND] Implémentation polling dashboard',
    epicName: 'Frontend & Dashboard',
    statusTarget: 'done',
  },
  {
    summary: '[FRONTEND] Gestion backoff pour éviter 429',
    epicName: 'Frontend & Dashboard',
    statusTarget: 'done',
  },
  { summary: '[FRONTEND] Gestion états paiement UI', epicName: 'Frontend & Dashboard', statusTarget: 'done' },
  { summary: '[FRONTEND] Fix boucle refresh dashboard', epicName: 'Frontend & Dashboard', statusTarget: 'done' },
  {
    summary: '[BACKEND] Mise en place rate limiting Throttler',
    epicName: 'Infrastructure & Qualité',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Validation DTO class-validator',
    epicName: 'Infrastructure & Qualité',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Validation variables env Joi',
    epicName: 'Infrastructure & Qualité',
    statusTarget: 'done',
  },
  {
    summary: '[BACKEND] Sécurisation headers Helmet CSP',
    epicName: 'Infrastructure & Qualité',
    statusTarget: 'done',
  },
  { summary: '[BACKEND] Gestion CSRF cookie', epicName: 'Infrastructure & Qualité', statusTarget: 'done' },
  { summary: '[INFRA] Setup Docker Postgres', epicName: 'Infrastructure & Qualité', statusTarget: 'done' },
  { summary: '[INFRA] Script setup.ps1 automatisé', epicName: 'Infrastructure & Qualité', statusTarget: 'done' },
  { summary: '[TEST] Tests frontend Vitest', epicName: 'Infrastructure & Qualité', statusTarget: 'done' },
  { summary: '[ADMIN] Panel admin complet', epicName: null, statusTarget: 'todo' },
  { summary: '[PERF] Optimisation requêtes DB', epicName: null, statusTarget: 'todo' },
  { summary: '[FEATURE] Messagerie temps réel avancée', epicName: null, statusTarget: 'todo' },
];

const SUMMARY_SPEC_MAP = new Map(
  TICKET_SPECS.map((spec) => [normalizeText(spec.summary), { epicName: spec.epicName, statusTarget: spec.statusTarget }]),
);

const DONE_STATUS_CANDIDATES = ['Terminé(e)', 'Terminé', 'Done', 'Fait', 'Résolu', 'Closed', 'Completed'];
const TODO_STATUS_CANDIDATES = ['À faire', 'A faire', 'To Do', 'Open', 'Backlog', 'Selected for Development'];

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s/-]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function createAdf(text) {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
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
  const fallback = await jira.get('/search', { params });
  return fallback.data;
}

async function fetchAllIssuesByJql(jira, jql, fields) {
  const issues = [];
  let startAt = 0;
  const maxResults = 100;

  while (true) {
    const data = await searchWithFallback(jira, {
      jql,
      startAt,
      maxResults,
      fields: fields.join(','),
    });

    const chunk = Array.isArray(data.issues) ? data.issues : [];
    issues.push(...chunk);
    startAt += chunk.length;
    const total = Number(data.total || 0);
    if (chunk.length === 0 || startAt >= total) {
      break;
    }
  }

  return issues;
}

async function fetchFieldIds(jira) {
  const response = await jira.get('/field');
  const fields = Array.isArray(response.data) ? response.data : [];

  const epicLinkField = fields.find((field) => {
    const name = normalizeText(field.name);
    const custom = normalizeText(field.schema && field.schema.custom);
    return name === 'epic link' || custom.includes('gh-epic-link');
  });

  const epicNameField = fields.find((field) => {
    const name = normalizeText(field.name);
    const custom = normalizeText(field.schema && field.schema.custom);
    return name === 'epic name' || custom.includes('gh-epic-label');
  });

  return {
    epicLinkFieldId: epicLinkField ? epicLinkField.id : null,
    epicNameFieldId: epicNameField ? epicNameField.id : null,
  };
}

async function fetchProjectIssueTypes(jira, projectKey) {
  const response = await jira.get(`/project/${encodeURIComponent(projectKey)}`);
  return Array.isArray(response.data && response.data.issueTypes) ? response.data.issueTypes : [];
}

function resolveEpicIssueType(issueTypes) {
  const byName = new Map(issueTypes.map((type) => [normalizeText(type.name), type]));
  if (byName.has('epic')) {
    return byName.get('epic');
  }
  for (const type of issueTypes) {
    const normalized = normalizeText(type.name);
    if (normalized.includes('epic') || normalized.includes('epopee') || normalized.includes('epique')) {
      return type;
    }
  }
  return null;
}

function getTargetKeys(projectKey) {
  const keys = [];
  for (let id = 208; id <= 252; id += 1) {
    keys.push(`${projectKey}-${id}`);
  }
  return keys;
}

function getCurrentEpicKey(issue, epicLinkFieldId) {
  const parentKey = issue && issue.fields && issue.fields.parent && issue.fields.parent.key ? issue.fields.parent.key : null;
  if (parentKey) {
    return parentKey;
  }

  if (!epicLinkFieldId || !issue || !issue.fields) {
    return null;
  }
  const epicLinkValue = issue.fields[epicLinkFieldId];
  if (!epicLinkValue) {
    return null;
  }
  if (typeof epicLinkValue === 'string') {
    return epicLinkValue;
  }
  if (typeof epicLinkValue === 'object' && epicLinkValue.key) {
    return epicLinkValue.key;
  }
  return null;
}

function statusLooksLike(name, candidates) {
  const normalized = normalizeText(name);
  return candidates.some((candidate) => {
    const candidateNorm = normalizeText(candidate);
    return normalized === candidateNorm || normalized.includes(candidateNorm) || candidateNorm.includes(normalized);
  });
}

function isAlreadyInTargetStatus(issue, targetBucket) {
  const status = issue && issue.fields && issue.fields.status ? issue.fields.status : null;
  const statusName = status && status.name ? status.name : '';
  const statusCategory = status && status.statusCategory && status.statusCategory.key ? status.statusCategory.key : '';

  if (targetBucket === 'done') {
    return statusLooksLike(statusName, DONE_STATUS_CANDIDATES) || normalizeText(statusCategory) === 'done';
  }
  return statusLooksLike(statusName, TODO_STATUS_CANDIDATES) || normalizeText(statusCategory) === 'new';
}

function chooseTransition(transitions, targetBucket) {
  const statusCandidates = targetBucket === 'done' ? DONE_STATUS_CANDIDATES : TODO_STATUS_CANDIDATES;
  const statusCategoryTarget = targetBucket === 'done' ? 'done' : 'new';

  for (const candidate of statusCandidates) {
    const found = transitions.find((transition) => {
      const toName = transition && transition.to && transition.to.name ? transition.to.name : '';
      return normalizeText(toName) === normalizeText(candidate);
    });
    if (found) {
      return found;
    }
  }

  for (const transition of transitions) {
    const toName = transition && transition.to && transition.to.name ? transition.to.name : '';
    if (statusLooksLike(toName, statusCandidates)) {
      return transition;
    }
  }

  for (const transition of transitions) {
    const statusCategory =
      transition && transition.to && transition.to.statusCategory && transition.to.statusCategory.key
        ? transition.to.statusCategory.key
        : '';
    if (normalizeText(statusCategory) === statusCategoryTarget) {
      return transition;
    }
  }

  return null;
}

async function ensureEpics(jira, env, epicIssueType, epicNameFieldId, apiErrors) {
  const epicsCreated = [];
  const epicsFound = [];

  const existingEpicIssues = await fetchAllIssuesByJql(
    jira,
    `project = "${env.projectKey}" AND issuetype = "${epicIssueType.name}"`,
    ['summary'],
  );
  const existingMap = new Map();
  for (const issue of existingEpicIssues) {
    const summary = issue && issue.fields ? issue.fields.summary : '';
    existingMap.set(normalizeText(summary), issue.key);
  }

  const epicMap = new Map();

  for (const epicName of EPIC_NAMES) {
    const normalizedEpic = normalizeText(epicName);
    if (existingMap.has(normalizedEpic)) {
      const existingKey = existingMap.get(normalizedEpic);
      epicMap.set(normalizedEpic, existingKey);
      epicsFound.push({ key: existingKey, summary: epicName });
      continue;
    }

    const fields = {
      project: { key: env.projectKey },
      summary: epicName,
      issuetype: { id: epicIssueType.id },
      description: createAdf(`Epic auto-créé pour rattachement des tickets COV6-208 à COV6-252.`),
    };
    if (epicNameFieldId) {
      fields[epicNameFieldId] = epicName;
    }

    try {
      const response = await jira.post('/issue', { fields });
      const epicKey = response && response.data && response.data.key ? response.data.key : '(clé inconnue)';
      epicMap.set(normalizedEpic, epicKey);
      epicsCreated.push({ key: epicKey, summary: epicName });
    } catch (error) {
      const errors = error.response && error.response.data && error.response.data.errors ? error.response.data.errors : {};
      const epicNameFieldRejected =
        epicNameFieldId &&
        Object.prototype.hasOwnProperty.call(errors, epicNameFieldId) &&
        normalizeText(errors[epicNameFieldId]).includes('cannot be set');

      if (epicNameFieldRejected) {
        try {
          const retryWithoutEpicName = { ...fields };
          delete retryWithoutEpicName[epicNameFieldId];
          const retryWithoutFieldResponse = await jira.post('/issue', { fields: retryWithoutEpicName });
          const retryWithoutFieldKey =
            retryWithoutFieldResponse && retryWithoutFieldResponse.data && retryWithoutFieldResponse.data.key
              ? retryWithoutFieldResponse.data.key
              : '(clé inconnue)';
          epicMap.set(normalizedEpic, retryWithoutFieldKey);
          epicsCreated.push({ key: retryWithoutFieldKey, summary: epicName });
          continue;
        } catch (retryWithoutFieldError) {
          apiErrors.push({
            scope: `create epic ${epicName}`,
            message: formatAxiosError(retryWithoutFieldError),
          });
          continue;
        }
      }

      const missingEpicNameField = Object.entries(errors).find(([, message]) =>
        normalizeText(message).includes('epic name'),
      );

      if (missingEpicNameField && !epicNameFieldId) {
        try {
          const retryFields = { ...fields, [missingEpicNameField[0]]: epicName };
          const retryResponse = await jira.post('/issue', { fields: retryFields });
          const retryKey =
            retryResponse && retryResponse.data && retryResponse.data.key ? retryResponse.data.key : '(clé inconnue)';
          epicMap.set(normalizedEpic, retryKey);
          epicsCreated.push({ key: retryKey, summary: epicName });
          continue;
        } catch (retryError) {
          apiErrors.push({
            scope: `create epic ${epicName}`,
            message: formatAxiosError(retryError),
          });
          continue;
        }
      }

      apiErrors.push({
        scope: `create epic ${epicName}`,
        message: formatAxiosError(error),
      });
    }
  }

  return { epicMap, epicsCreated, epicsFound };
}

async function linkIssueToEpic(jira, issue, epicKey, epicLinkFieldId) {
  const issueKey = issue.key;

  if (!epicKey) {
    return { changed: false, mode: 'none', reason: 'epic manquant' };
  }

  const currentEpic = getCurrentEpicKey(issue, epicLinkFieldId);
  if (currentEpic && normalizeText(currentEpic) === normalizeText(epicKey)) {
    return { changed: false, mode: 'already-linked', reason: 'déjà rattaché' };
  }

  const attempts = [];
  if (epicLinkFieldId) {
    attempts.push({
      mode: 'epicLink',
      payload: { fields: { [epicLinkFieldId]: epicKey } },
    });
  }
  attempts.push({
    mode: 'parent',
    payload: { fields: { parent: { key: epicKey } } },
  });

  let lastError = null;

  for (const attempt of attempts) {
    try {
      await jira.put(`/issue/${encodeURIComponent(issueKey)}`, attempt.payload);
      return { changed: true, mode: attempt.mode, reason: '' };
    } catch (error) {
      lastError = error;
      const fieldErrors = error.response && error.response.data && error.response.data.errors ? error.response.data.errors : {};
      const isExpectedFieldFailure =
        (attempt.mode === 'epicLink' && epicLinkFieldId && Object.prototype.hasOwnProperty.call(fieldErrors, epicLinkFieldId)) ||
        (attempt.mode === 'parent' && Object.prototype.hasOwnProperty.call(fieldErrors, 'parent'));

      if (isExpectedFieldFailure) {
        continue;
      }
    }
  }

  throw lastError || new Error(`Impossible de rattacher ${issueKey} à l'epic ${epicKey}`);
}

async function transitionIssue(jira, issue, targetBucket, detectedStatuses) {
  const issueKey = issue.key;

  if (!targetBucket) {
    return { changed: false, reason: 'aucune cible de statut' };
  }

  if (isAlreadyInTargetStatus(issue, targetBucket)) {
    const currentStatusName = issue && issue.fields && issue.fields.status && issue.fields.status.name ? issue.fields.status.name : '';
    return { changed: false, reason: `déjà dans un statut ${targetBucket} (${currentStatusName})` };
  }

  const response = await jira.get(`/issue/${encodeURIComponent(issueKey)}/transitions`);
  const transitions = Array.isArray(response.data && response.data.transitions) ? response.data.transitions : [];

  for (const transition of transitions) {
    const toName = transition && transition.to && transition.to.name ? transition.to.name : '';
    if (toName) {
      detectedStatuses.add(toName);
    }
  }

  const transition = chooseTransition(transitions, targetBucket);
  if (!transition) {
    return { changed: false, reason: `aucune transition disponible vers ${targetBucket}` };
  }

  await jira.post(`/issue/${encodeURIComponent(issueKey)}/transitions`, {
    transition: { id: transition.id },
  });

  const finalStatus = transition && transition.to && transition.to.name ? transition.to.name : '(inconnu)';
  return { changed: true, reason: `transitionné vers ${finalStatus}` };
}

async function main() {
  const env = getEnvOrFail();
  const jira = buildJiraClient(env);

  const epicsCreated = [];
  const epicsFound = [];
  const ticketsAttached = [];
  const ticketsTransitioned = [];
  const ticketsUnchanged = [];
  const apiErrors = [];
  const detectedStatuses = new Set();

  console.log(`Connexion à Jira Cloud: ${env.baseUrl}`);
  console.log(`Projet cible: ${env.projectKey}`);

  let fieldIds;
  try {
    fieldIds = await fetchFieldIds(jira);
  } catch (error) {
    fieldIds = { epicLinkFieldId: null, epicNameFieldId: null };
    apiErrors.push({ scope: 'fetch fields', message: formatAxiosError(error) });
  }

  let issueTypes = [];
  try {
    issueTypes = await fetchProjectIssueTypes(jira, env.projectKey);
  } catch (error) {
    apiErrors.push({ scope: 'fetch project issue types', message: formatAxiosError(error) });
  }

  const epicIssueType = resolveEpicIssueType(issueTypes);
  if (!epicIssueType) {
    console.error('\n=== Résultat correction Jira ===');
    console.log('\nEpics créés (0):\n- Aucun');
    console.log('\nEpics trouvés (0):\n- Aucun');
    console.log('\nTickets rattachés (0):\n- Aucun');
    console.log('\nTickets transitionnés (0):\n- Aucun');
    console.log('\nTickets non modifiés (0):\n- Aucun');
    apiErrors.push({
      scope: 'resolve epic issue type',
      message: 'Type Epic introuvable dans la configuration du projet.',
    });
    console.log(`\nErreurs API (${apiErrors.length}):`);
    for (const err of apiErrors) {
      console.log(`- ${err.scope} -> ${err.message}`);
    }
    process.exit(1);
  }

  try {
    const epicResult = await ensureEpics(jira, env, epicIssueType, fieldIds.epicNameFieldId, apiErrors);
    epicsCreated.push(...epicResult.epicsCreated);
    epicsFound.push(...epicResult.epicsFound);

    const targetKeys = getTargetKeys(env.projectKey);
    const jql = `project = "${env.projectKey}" AND key in (${targetKeys.join(',')}) ORDER BY key ASC`;
    const fields = ['summary', 'status', 'parent'];
    if (fieldIds.epicLinkFieldId) {
      fields.push(fieldIds.epicLinkFieldId);
    }

    const issues = await fetchAllIssuesByJql(jira, jql, fields);
    const issueMap = new Map(issues.map((issue) => [issue.key, issue]));

    for (const key of targetKeys) {
      const issue = issueMap.get(key);
      if (!issue) {
        ticketsUnchanged.push({ key, reason: 'ticket introuvable dans Jira' });
        continue;
      }

      const currentStatusName =
        issue && issue.fields && issue.fields.status && issue.fields.status.name ? issue.fields.status.name : '';
      if (currentStatusName) {
        detectedStatuses.add(currentStatusName);
      }

      const summary = issue && issue.fields && issue.fields.summary ? issue.fields.summary : '';
      const spec = SUMMARY_SPEC_MAP.get(normalizeText(summary));
      if (!spec) {
        ticketsUnchanged.push({ key, reason: `summary non reconnue: "${summary}"` });
        continue;
      }

      let somethingChanged = false;

      if (spec.epicName) {
        const targetEpicKey = epicResult.epicMap.get(normalizeText(spec.epicName));
        if (!targetEpicKey) {
          ticketsUnchanged.push({ key, reason: `Epic "${spec.epicName}" indisponible` });
        } else {
          try {
            const linkResult = await linkIssueToEpic(jira, issue, targetEpicKey, fieldIds.epicLinkFieldId);
            if (linkResult.changed) {
              somethingChanged = true;
              ticketsAttached.push({ key, epicKey: targetEpicKey, mode: linkResult.mode });
            }
          } catch (error) {
            apiErrors.push({
              scope: `link ${key} -> ${spec.epicName}`,
              message: formatAxiosError(error),
            });
          }
        }
      }

      try {
        const transitionResult = await transitionIssue(jira, issue, spec.statusTarget, detectedStatuses);
        if (transitionResult.changed) {
          somethingChanged = true;
          ticketsTransitioned.push({ key, result: transitionResult.reason });
        } else if (!somethingChanged) {
          ticketsUnchanged.push({ key, reason: transitionResult.reason });
        }
      } catch (error) {
        apiErrors.push({
          scope: `transition ${key}`,
          message: formatAxiosError(error),
        });
        if (!somethingChanged) {
          ticketsUnchanged.push({ key, reason: 'non modifié (erreur transition)' });
        }
      }
    }
  } catch (error) {
    apiErrors.push({ scope: 'fatal flow', message: formatAxiosError(error) });
  }

  console.log('\n=== Résultat correction Jira ===');

  console.log(`\nEpics créés (${epicsCreated.length}):`);
  if (epicsCreated.length === 0) {
    console.log('- Aucun');
  } else {
    for (const epic of epicsCreated) {
      console.log(`- ${epic.key} | ${epic.summary}`);
    }
  }

  console.log(`\nEpics trouvés (${epicsFound.length}):`);
  if (epicsFound.length === 0) {
    console.log('- Aucun');
  } else {
    for (const epic of epicsFound) {
      console.log(`- ${epic.key} | ${epic.summary}`);
    }
  }

  console.log(`\nTickets rattachés (${ticketsAttached.length}):`);
  if (ticketsAttached.length === 0) {
    console.log('- Aucun');
  } else {
    for (const item of ticketsAttached) {
      console.log(`- ${item.key} -> ${item.epicKey} (${item.mode})`);
    }
  }

  console.log(`\nTickets transitionnés (${ticketsTransitioned.length}):`);
  if (ticketsTransitioned.length === 0) {
    console.log('- Aucun');
  } else {
    for (const item of ticketsTransitioned) {
      console.log(`- ${item.key} (${item.result})`);
    }
  }

  console.log(`\nTickets non modifiés (${ticketsUnchanged.length}):`);
  if (ticketsUnchanged.length === 0) {
    console.log('- Aucun');
  } else {
    for (const item of ticketsUnchanged) {
      console.log(`- ${item.key} (${item.reason})`);
    }
  }

  const sortedStatuses = Array.from(detectedStatuses).sort((a, b) => a.localeCompare(b, 'fr'));
  console.log(`\nStatuts détectés dans le workflow (${sortedStatuses.length}):`);
  if (sortedStatuses.length === 0) {
    console.log('- Aucun');
  } else {
    for (const status of sortedStatuses) {
      console.log(`- ${status}`);
    }
  }

  console.log(`\nErreurs API (${apiErrors.length}):`);
  if (apiErrors.length === 0) {
    console.log('- Aucune');
  } else {
    for (const err of apiErrors) {
      console.log(`- ${err.scope} -> ${err.message}`);
    }
  }
}

main().catch((error) => {
  console.error(`Erreur fatale: ${formatAxiosError(error)}`);
  process.exit(1);
});
