// src/common/constants/di.tokens.ts
// Jetons d'injection pour DI (use strings for simplicity)
export const DI_TOKENS = {
  REDIS: 'REDIS_CLIENT',
  PRISMA: 'PRISMA_CLIENT',
  // add more tokens here if needed
} as const;
