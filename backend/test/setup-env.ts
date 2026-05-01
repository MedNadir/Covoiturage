// Valeurs minimales pour executer les tests avec le schema env securise.
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-characters-long';
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';
process.env.MAPBOX_TOKEN =
  process.env.MAPBOX_TOKEN || 'pk.test.token.with.minimum.required.length';

// Stripe est optionnel: on le desactive explicitement en tests pour ne pas forcer le webhook secret.
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
