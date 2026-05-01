import { IsIn, IsUUID } from 'class-validator';

export class CreatePaymentIntentDto {
  @IsUUID('4')
  reservationId: string;

  @IsIn(['card', 'apple-pay', 'google-pay', 'wallet'])
  method: 'card' | 'apple-pay' | 'google-pay' | 'wallet';
}
