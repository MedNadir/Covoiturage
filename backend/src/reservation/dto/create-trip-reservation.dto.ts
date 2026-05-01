import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class CreateTripReservationDto {
  @IsUUID('4')
  tripId: string;

  @IsInt({ message: 'Le nombre de places doit être un entier' })
  @Min(1, { message: 'Minimum 1 place par réservation' })
  @Max(8, { message: 'Maximum 8 places par réservation' })
  seats: number = 1;
}

