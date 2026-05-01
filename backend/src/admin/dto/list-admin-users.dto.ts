import { IsOptional, IsString } from 'class-validator';
import { AdminPaginationDto } from './admin-pagination.dto';

export class ListAdminUsersDto extends AdminPaginationDto {
  @IsOptional()
  @IsString()
  q?: string;
}
