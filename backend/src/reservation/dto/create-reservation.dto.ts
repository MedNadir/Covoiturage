import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * DTO pour la création d'une réservation.
 *
 * seats : nombre de places à réserver (optionnel, défaut 1)
 *   - doit être un entier
 *   - minimum 1
 *   - maximum 8 (limite raisonnable par réservation)
 */
export class CreateReservationDto {
  @IsOptional()
  @IsInt({ message: 'Le nombre de places doit être un entier' })
  @Min(1, { message: 'Minimum 1 place par réservation' })
  @Max(8, { message: 'Maximum 8 places par réservation' })
  seats?: number = 1;
}
