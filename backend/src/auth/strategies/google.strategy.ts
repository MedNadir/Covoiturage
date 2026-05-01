import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy, VerifyCallback } from 'passport-google-oauth20';
import type { GoogleProfileData } from '../auth.service';

type GoogleProfileJson = {
  email_verified?: boolean;
};

function readEmailVerified(profile: Profile): boolean | undefined {
  const email = profile.emails?.[0] as { verified?: boolean } | undefined;
  if (typeof email?.verified === 'boolean') {
    return email.verified;
  }

  const json = profile._json as GoogleProfileJson | undefined;
  return typeof json?.email_verified === 'boolean'
    ? json.email_verified
    : undefined;
}

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    super({
      clientID:
        configService.get<string>('GOOGLE_CLIENT_ID') ?? 'google-disabled',
      clientSecret:
        configService.get<string>('GOOGLE_CLIENT_SECRET') ?? 'google-disabled',
      callbackURL:
        configService.get<string>('GOOGLE_CALLBACK_URL') ??
        'http://localhost:3000/api/v1/auth/google/callback',
      scope: ['email', 'profile'],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): void {
    const email = profile.emails?.[0]?.value?.trim().toLowerCase();
    if (!email) {
      done(new UnauthorizedException('Email Google manquant'), false);
      return;
    }

    if (readEmailVerified(profile) === false) {
      done(new UnauthorizedException('Email Google non verifie'), false);
      return;
    }

    const user: GoogleProfileData = {
      googleId: profile.id,
      email,
      firstName: profile.name?.givenName ?? null,
      lastName: profile.name?.familyName ?? null,
      avatar: profile.photos?.[0]?.value ?? null,
    };

    done(null, user);
  }
}
