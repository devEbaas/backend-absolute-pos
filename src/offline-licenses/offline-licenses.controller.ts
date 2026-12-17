import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AdminAccessGuard } from '../common/guards/admin-access.guard';
import { CreateOfflineLicenseRequestDto } from './dto/create-offline-license-request.dto';
import { OfflineLicensesService } from './offline-licenses.service';
import { OptionalAppDto } from '../apps/app-field';
import { ListOfflineLicenseRequestsQuery } from './dto/list-offline-license-requests.query';
import { MoveOfflineLicenseRequestDto } from './dto/move-offline-license-request.dto';
import { hours, minutes } from '@nestjs/throttler';
import { ThrottleByIp } from '../common/throttle/throttle';

// Público — sin guard, igual que DemoRequestsPublicController. El
// hardwareId es la única identidad; no requiere que la instalación esté
// emparejada (a diferencia de LicensesSelfController, que usa DeviceAuthGuard).
@ApiTags('offline-licenses')
@Controller('offline-licenses')
export class OfflineLicensesPublicController {
  constructor(private readonly offlineLicenses: OfflineLicensesService) {}

  @Post('request')
  @ThrottleByIp(10, hours(1))
  request(@Body() dto: CreateOfflineLicenseRequestDto) {
    return this.offlineLicenses.request(dto);
  }

  @Get('status/:hardwareId')
  @ThrottleByIp(30, minutes(1))
  getStatus(
    @Param('hardwareId') hardwareId: string,
    @Query() query: OptionalAppDto,
  ) {
    return this.offlineLicenses.getStatus(hardwareId, query.app);
  }
}

// Bandeja de solicitudes para pos-root-dashboard — mismo guard que
// LicensesAdminController/DemoRequestsAdminController (master key o JWT de
// platform-admin).
@ApiTags('admin/offline-licenses')
@ApiBearerAuth('bearer')
@UseGuards(AdminAccessGuard)
@Controller('admin/offline-license-requests')
export class OfflineLicensesAdminController {
  constructor(private readonly offlineLicenses: OfflineLicensesService) {}

  @Get()
  findAll(@Query() query: ListOfflineLicenseRequestsQuery) {
    return this.offlineLicenses.findAll(query.status, query.app);
  }

  @Post(':id/approve')
  approve(@Param('id') id: string, @Req() req: Request) {
    return this.offlineLicenses.approve(id, req.platformAdmin?.id ?? null);
  }

  @Post(':id/app')
  @HttpCode(200)
  moveToApp(
    @Param('id') id: string,
    @Body() dto: MoveOfflineLicenseRequestDto,
  ) {
    return this.offlineLicenses.moveToApp(id, dto.app);
  }

  @Post(':id/reject')
  reject(@Param('id') id: string, @Req() req: Request) {
    return this.offlineLicenses.reject(id, req.platformAdmin?.id ?? null);
  }
}
