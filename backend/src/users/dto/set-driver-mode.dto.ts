import { IsBoolean } from 'class-validator';

export class SetDriverModeDto {
  @IsBoolean()
  enabled!: boolean;
}
