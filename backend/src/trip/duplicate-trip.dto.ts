import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
} from 'class-validator';
import { MAX_TRIP_BATCH } from './trip.constants';

/** DTO utilisé lors de la duplication d'un trajet existant. */
export class DuplicateTripDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_TRIP_BATCH)
  @ArrayUnique()
  @IsDateString({}, { each: true })
  newDates!: string[]; // ISO 8601
}
