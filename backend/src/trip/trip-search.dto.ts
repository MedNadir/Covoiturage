import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  IsValidLatitude,
  IsValidLongitude,
} from './validators/coordinate.validators';

export class SearchTripsDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateMin?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateMax?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-840)
  @Max(840)
  tzOffsetMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-840)
  @Max(840)
  tzOffsetMinutesStart?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-840)
  @Max(840)
  tzOffsetMinutesEnd?: number;

  @IsOptional()
  @Type(() => Number)
  @IsValidLatitude({ message: 'Latitude de départ invalide' })
  departureLat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsValidLongitude({ message: 'Longitude de départ invalide' })
  departureLng?: number;

  @IsOptional()
  @Type(() => Number)
  @IsValidLatitude({ message: 'Latitude d\'arrivée invalide' })
  destinationLat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsValidLongitude({ message: 'Longitude d\'arrivée invalide' })
  destinationLng?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  radiusKm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seatsMin?: number;

  @IsOptional()
  @Type(() => Number)
  @Min(0)
  priceMax?: number;

  @IsOptional()
  @IsIn(['departure_asc', 'price_asc', 'price_desc', 'distance_asc'])
  sort?: 'departure_asc' | 'price_asc' | 'price_desc' | 'distance_asc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsIn(['driver', 'passenger', 'all'])
  view?: 'driver' | 'passenger' | 'all';
}
