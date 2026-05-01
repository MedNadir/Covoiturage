import { IsOptional, IsString } from 'class-validator';

export class LogoutDto {
  @IsOptional()
  @IsString() // doit être string si présent
  refreshToken?: string;

  @IsOptional()
  @IsString()
  deviceId?: string; // optionnel (ex: déconnexion d’un appareil)
}
