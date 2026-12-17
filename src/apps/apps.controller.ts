import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdminAccessGuard } from '../common/guards/admin-access.guard';
import { AppsService } from './apps.service';

// Catálogo de apps + contadores para el hub "Todas las apps" y el selector
// de app de admin-pos-dashboard.
@ApiTags('admin/apps')
@ApiBearerAuth('bearer')
@UseGuards(AdminAccessGuard)
@Controller('admin/apps')
export class AppsController {
  constructor(private readonly apps: AppsService) {}

  @Get()
  overview() {
    return this.apps.overview();
  }
}
