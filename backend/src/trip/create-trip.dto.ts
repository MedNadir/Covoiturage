import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { MAX_TRIP_BATCH } from './trip.constants';
import {
  IsValidLatitude,
  IsValidLongitude,
} from './validators/coordinate.validators';

export class CreateTripDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  departureLabel: string;

  @IsValidLatitude({ message: 'Latitude de départ invalide' })
  departureLat: number;

  @IsValidLongitude({ message: 'Longitude de départ invalide' })
  departureLng: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  destinationLabel: string;

  @IsValidLatitude({ message: 'Latitude d\'arrivée invalide' })
  destinationLat: number;

  @IsValidLongitude({ message: 'Longitude d\'arrivée invalide' })
  destinationLng: number;

  @IsOptional()
  @IsObject()
  routeGeometry?: object;

  @ValidateIf((dto: CreateTripDto) => !dto.departureTimes?.length)
  @IsDateString()
  departureTime?: string;

  @ValidateIf((dto: CreateTripDto) => Array.isArray(dto.departureTimes))
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_TRIP_BATCH)
  @ArrayUnique()
  @IsDateString({}, { each: true })
  departureTimes?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsString({ each: true })
  recurringDays?: string[];

  @IsInt()
  @Min(1)
  @Max(16)
  availableSeats: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(16)
  totalSeats?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999)
  price?: number;
}