// Interface pour typer la requête avec user injecté par JWT
import type { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    isActive: boolean;
    isDriverMode: boolean;
    // autres champs du JWT si besoin
  };
}
