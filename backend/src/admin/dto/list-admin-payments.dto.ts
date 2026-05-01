import { IsEnum, IsOptional } from 'class-validator';
import { PaymentStatus } from '@prisma/client';
import { AdminPaginationDto } from './admin-pagination.dto';

export class ListAdminPaymentsDto extends AdminPaginationDto {
  @IsOptional()
  @IsEnum(PaymentStatus)
  status?: PaymentStatus;
}
