import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Custom validator to ensure a value is a valid latitude
 * Latitude must be a finite number between -90 and 90
 */
@ValidatorConstraint({ name: 'isValidLatitude', async: false })
export class IsValidLatitudeConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    // Must be a number
    if (typeof value !== 'number') {
      return false;
    }

    // Must be finite (not NaN, not Infinity, not -Infinity)
    if (!Number.isFinite(value)) {
      return false;
    }

    // Must be within valid latitude range
    return value >= -90 && value <= 90;
  }

  defaultMessage(): string {
    return 'Latitude must be a finite number between -90 and 90';
  }
}

/**
 * Custom validator to ensure a value is a valid longitude
 * Longitude must be a finite number between -180 and 180
 */
@ValidatorConstraint({ name: 'isValidLongitude', async: false })
export class IsValidLongitudeConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    // Must be a number
    if (typeof value !== 'number') {
      return false;
    }

    // Must be finite (not NaN, not Infinity, not -Infinity)
    if (!Number.isFinite(value)) {
      return false;
    }

    // Must be within valid longitude range
    return value >= -180 && value <= 180;
  }

  defaultMessage(): string {
    return 'Longitude must be a finite number between -180 and 180';
  }
}

/**
 * Decorator to validate latitude values
 * Usage: @IsValidLatitude()
 */
export function IsValidLatitude(
  validationOptions?: ValidationOptions,
) {
  return function (target: object, propertyName: string) {
    registerDecorator({
      target: target.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsValidLatitudeConstraint,
    });
  };
}

/**
 * Decorator to validate longitude values
 * Usage: @IsValidLongitude()
 */
export function IsValidLongitude(
  validationOptions?: ValidationOptions,
) {
  return function (target: object, propertyName: string) {
    registerDecorator({
      target: target.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsValidLongitudeConstraint,
    });
  };
}

