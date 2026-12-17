import { Module } from '@nestjs/common';
import { AppsController } from './apps.controller';
import { AppsService } from './apps.service';
import { PlatformAdminsModule } from '../platform-admins/platform-admins.module';
import { ComandaAdminModule } from '../comanda-admin/comanda-admin.module';

@Module({
  imports: [PlatformAdminsModule, ComandaAdminModule],
  controllers: [AppsController],
  providers: [AppsService],
})
export class AppsModule {}
