import { IsIn, IsInt, IsUUID, Max, Min } from 'class-validator';

export class CreatePaymentCheckoutDto {
  @IsUUID('4')
  tripId: string;

  @IsInt()
  @Min(1)
  @Max(8)
  seats: number;

  @IsIn(['card', 'apple-pay', 'google-pay', 'wallet'])
  method: 'card' | 'apple-pay' | 'google-pay' | 'wallet';
}
