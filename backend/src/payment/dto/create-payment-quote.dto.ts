import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class CreatePaymentQuoteDto {
  @IsUUID('4')
  tripId: string;

  @IsInt()
  @Min(1)
  @Max(8)
  seats: number;
}
