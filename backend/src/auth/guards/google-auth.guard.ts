import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';

/**
 * GoogleAuthGuard
 *
 * Rôle : déclenche le flow OAuth2 Google via Passport.
 * Pourquoi : avant de laisser passer la requête vers /auth/google et
 *   /auth/google/callback, on vérifie que la configuration est complète.
 *   Sans cela, Passport remonterait une erreur opaque côté utilisateur.
 */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(private readonly configService: ConfigService) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.configService.get<string>('GOOGLE_CLIENT_SECRET');
    const callbackUrl = this.configService.get<string>('GOOGLE_CALLBACK_URL');

    if (!clientId || !clientSecret || !callbackUrl) {
      throw new ServiceUnavailableException('Google OAuth non configure');
    }

    return super.canActivate(context);
  }
}
