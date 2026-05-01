import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateNotificationDto {
  @IsIn(['booking', 'message', 'reminder', 'payment', 'system'])
  type: 'booking' | 'message' | 'reminder' | 'payment' | 'system';

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @IsString()
  @MinLength(2)
  @MaxLength(600)
  message: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  actionUrl?: string;
}

