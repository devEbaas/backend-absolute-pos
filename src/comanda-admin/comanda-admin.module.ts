import { Module } from '@nestjs/common';
import { ComandaAdminController } from './comanda-admin.controller';
import { ComandaAdminClient } from './comanda-admin.client';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';

@Module({
  controllers: [ComandaAdminController],
  providers: [ComandaAdminClient, PlatformAdminGuard],
})
export class ComandaAdminModule {}
