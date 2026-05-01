import { IsLatitude, IsLongitude, IsString, MaxLength, MinLength } from 'class-validator';

export class GeocodingSuggestQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  q: string;
}

export class GeocodingReverseQueryDto {
  @IsLatitude()
  lat: number;

  @IsLongitude()
  lon: number;
}

export class GeocodingSuggestionDto {
  @IsString()
  label: string;

  @IsLatitude()
  latitude: number;

  @IsLongitude()
  longitude: number;
}

