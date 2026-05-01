// src/database/database.module.ts
import { Module, Global } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';

// Global module that re-exports database related modules (Prisma)
@Global()
@Module({
  imports: [PrismaModule],
  exports: [PrismaModule],
})
export class DatabaseModule {}
