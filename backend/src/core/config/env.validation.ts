import * as Joi from 'joi';

const featureEnabledSchema = Joi.boolean()
  .truthy('true')
  .truthy('1')
  .falsy('false')
  .falsy('0')
  .default(true);

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  REQUEST_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(120000)
    .default(15000),
  RESPONSE_WRAP: Joi.boolean().truthy('true').falsy('false').default(false),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required()
    .messages({
      'any.required': 'DATABASE_URL est requis',
      'string.uri': 'DATABASE_URL doit etre une URL postgres/postgresql valide',
    }),
  JWT_SECRET: Joi.string().min(32).required().messages({
    'any.required': 'JWT_SECRET est requis',
    'string.min': 'JWT_SECRET doit contenir au moins 32 caracteres',
  }),

  ACCESS_TOKEN_TTL_SEC: Joi.number().integer().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().min(1).max(90).default(7),

  CORS_ORIGIN: Joi.string().min(1).required(),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:5173'),
  SENDGRID_API_KEY: Joi.string().allow('').optional(),
  EMAIL_FROM: Joi.when('SENDGRID_API_KEY', {
    is: Joi.string().min(1),
    then: Joi.string().email({ tlds: { allow: false } }).required().messages({
      'any.required':
        'EMAIL_FROM est requis lorsque SENDGRID_API_KEY est configure',
      'string.email': 'EMAIL_FROM doit etre une adresse email valide',
    }),
    otherwise: Joi.string().email({ tlds: { allow: false } }).allow('').optional(),
  }),
  SMTP_HOST: Joi.string().allow('').optional(),
  SMTP_PORT: Joi.number().integer().min(1).max(65535).optional(),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASS: Joi.string().allow('').optional(),

  GOOGLE_CLIENT_ID: Joi.string().empty('').optional(),
  GOOGLE_CLIENT_SECRET: Joi.string().empty('').optional(),
  GOOGLE_CALLBACK_URL: Joi.string().uri().empty('').optional(),

  MAPBOX_GEOCODING_ENABLED: featureEnabledSchema,
  MAPBOX_TOKEN: Joi.when('MAPBOX_GEOCODING_ENABLED', {
    is: true,
    then: Joi.string().min(20).required().messages({
      'any.required':
        'MAPBOX_TOKEN est requis lorsque MAPBOX_GEOCODING_ENABLED=true',
      'string.min':
        'MAPBOX_TOKEN doit contenir au moins 20 caracteres lorsque MAPBOX_GEOCODING_ENABLED=true',
    }),
    otherwise: Joi.string().allow('').optional(),
  }),

  PAYMENTS_ENABLED: featureEnabledSchema,
  STRIPE_WEBHOOK_ENABLED: featureEnabledSchema,
  AUTO_REFUND_ORPHANED_PAYMENTS: Joi.boolean()
    .truthy('true')
    .truthy('1')
    .falsy('false')
    .falsy('0')
    .default(false),

  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().integer().min(1).max(65535).default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),
  REDIS_TLS: Joi.boolean()
    .truthy('true')
    .truthy('1')
    .falsy('false')
    .falsy('0')
    .default(false),
  THROTTLER_REDIS_REQUIRED: Joi.boolean()
    .truthy('true')
    .truthy('1')
    .falsy('false')
    .falsy('0')
    .default(false),

  FORBID_NON_WHITELISTED: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(true),
  CSRF_ENABLED: Joi.boolean().truthy('true').falsy('false').default(true),

  THROTTLE_DEFAULT_LIMIT: Joi.number().integer().min(20).max(5000).default(300),
  THROTTLE_DEFAULT_TTL_SEC: Joi.number().integer().min(1).max(3600).default(60),
  THROTTLE_AUTH_LIMIT: Joi.number().integer().min(1).max(1000).default(10),
  THROTTLE_AUTH_TTL_SEC: Joi.number().integer().min(1).max(3600).default(60),
  THROTTLE_GEOCODING_LIMIT: Joi.number().integer().min(1).max(2000).default(60),
  THROTTLE_GEOCODING_TTL_SEC: Joi.number()
    .integer()
    .min(1)
    .max(3600)
    .default(60),
  THROTTLE_WEBHOOK_LIMIT: Joi.number().integer().min(1).max(1000).default(30),
  THROTTLE_WEBHOOK_TTL_SEC: Joi.number().integer().min(1).max(3600).default(60),

  STRIPE_SECRET_KEY: Joi.when('PAYMENTS_ENABLED', {
    is: true,
    then: Joi.when('NODE_ENV', {
      is: 'test',
      then: Joi.string().allow('').optional(),
      otherwise: Joi.string()
        .pattern(/^sk_(test|live)_[A-Za-z0-9]+$/)
        .required()
        .messages({
          'any.required':
            'STRIPE_SECRET_KEY est requis lorsque PAYMENTS_ENABLED=true',
          'string.pattern.base':
            'STRIPE_SECRET_KEY invalide (format attendu: sk_test_... ou sk_live_...)',
        }),
    }),
    otherwise: Joi.string().allow('').optional(),
  }),
  STRIPE_WEBHOOK_SECRET: Joi.when('STRIPE_WEBHOOK_ENABLED', {
    is: true,
    then: Joi.when('NODE_ENV', {
      is: 'test',
      then: Joi.string().allow('').optional(),
      otherwise: Joi.string()
        .pattern(/^whsec_[A-Za-z0-9]+$/)
        .required()
        .messages({
          'any.required':
            'STRIPE_WEBHOOK_SECRET est requis lorsque STRIPE_WEBHOOK_ENABLED=true',
          'string.pattern.base':
            'STRIPE_WEBHOOK_SECRET invalide (format attendu: whsec_...)',
        }),
    }),
    otherwise: Joi.string().allow('').optional(),
  }),
  STRIPE_API_VERSION: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}\.[A-Za-z0-9]+$/)
    .default('2026-03-25.dahlia')
    .messages({
      'string.pattern.base':
        'STRIPE_API_VERSION invalide (format attendu: yyyy-mm-dd.codename)',
    }),
  STRIPE_CURRENCY: Joi.string()
    .pattern(/^[a-z]{3}$/)
    .default('cad')
    .messages({
      'string.pattern.base':
        'STRIPE_CURRENCY invalide (format attendu: devise ISO lowercase, ex: cad)',
    }),

  PAYMENT_RECONCILIATION_INTERVAL_MS: Joi.number()
    .integer()
    .min(0)
    .max(86_400_000)
    .default(120_000),
  PAYMENT_RECONCILIATION_BATCH_SIZE: Joi.number()
    .integer()
    .min(1)
    .max(500)
    .default(100),
}).and('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL');
