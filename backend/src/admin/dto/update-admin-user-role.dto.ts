import { Role } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateAdminUserRoleDto {
  @IsEnum(Role)
  role!: Role;
}
