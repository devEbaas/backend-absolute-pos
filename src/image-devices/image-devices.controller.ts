import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';
import { ImageDevicesClient } from './image-devices.client';

// Terminales del servicio de imágenes de productos (Worker R2 del POS de
// escritorio). Proxy delgado: aquí solo se autentica al platform admin; el
// Worker genera el código, guarda solo su hash y lo invalida al usarse.
@ApiTags('admin/image-devices')
@ApiBearerAuth('bearer')
@UseGuards(PlatformAdminGuard)
@Controller('admin/image-devices')
export class ImageDevicesController {
  constructor(private readonly images: ImageDevicesClient) {}

  @Get()
  list() {
    return this.images.request('/devices');
  }

  // El código en claro viaja una sola vez: que ningún proxy o cliente lo cachee.
  @Post('activation-codes')
  @Header('Cache-Control', 'no-store')
  createActivationCode() {
    return this.images.request('/activation-codes', { method: 'POST' });
  }

  @Post(':id/revoke')
  @HttpCode(200)
  revoke(@Param('id', ParseUUIDPipe) id: string) {
    return this.images.request(`/devices/${id}/revoke`, { method: 'POST' });
  }
}
