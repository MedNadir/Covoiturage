import {
  IsOptional,
  IsString,
  IsNumber,
  IsDateString,
  IsInt,
} from 'class-validator';
import {
  IsValidLatitude,
  IsValidLongitude,
} from './validators/coordinate.validators';

export class UpdateTripDto {
  @IsOptional()
  @IsString()
  departureLabel?: string;

  @IsOptional()
  @IsValidLatitude({ message: 'Latitude de départ invalide' })
  departureLat?: number;

  @IsOptional()
  @IsValidLongitude({ message: 'Longitude de départ invalide' })
  departureLng?: number;

  @IsOptional()
  @IsString()
  destinationLabel?: string;

  @IsOptional()
  @IsValidLatitude({ message: 'Latitude d\'arrivée invalide' })
  destinationLat?: number;

  @IsOptional()
  @IsValidLongitude({ message: 'Longitude d\'arrivée invalide' })
  destinationLng?: number;

  @IsOptional()
  @IsDateString()
  departureTime?: string;

  @IsOptional()
  @IsInt()
  availableSeats?: number;

  @IsOptional()
  @IsInt()
  totalSeats?: number;

  @IsOptional()
  @IsNumber()
  price?: number;
}