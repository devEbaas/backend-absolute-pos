import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';
import { ComandaAdminClient } from './comanda-admin.client';
import { CreateComandaBusinessDto } from './dto/create-comanda-business.dto';
import { CreateComandaPairingCodeDto } from './dto/create-comanda-pairing-code.dto';

// Negocios y cajas de Absolute Comanda para admin-pos-dashboard. Proxy delgado
// a la API admin del servidor de comandas (ver ComandaAdminClient): aquí solo
// se autentica al platform admin y se valida la entrada. Solo JWT de platform
// admin (no master key) porque comandas registra quién hizo cada acción.
@ApiTags('admin/comanda')
@ApiBearerAuth('bearer')
@UseGuards(PlatformAdminGuard)
@Controller('admin/comanda')
export class ComandaAdminController {
  constructor(private readonly comanda: ComandaAdminClient) {}

  @Get('businesses')
  listBusinesses(@Req() req: Request) {
    return this.comanda.request('/businesses', { actor: actor(req) });
  }

  @Post('businesses')
  createBusiness(@Req() req: Request, @Body() dto: CreateComandaBusinessDto) {
    return this.comanda.request('/businesses', {
      method: 'POST',
      body: { name: dto.name },
      actor: actor(req),
    });
  }

  @Get('businesses/:id')
  getBusiness(@Req() req: Request, @Param('id') id: string) {
    return this.comanda.request(`/businesses/${seg(id)}`, {
      actor: actor(req),
    });
  }

  @Get('businesses/:id/pairing-codes')
  listPairingCodes(@Req() req: Request, @Param('id') id: string) {
    return this.comanda.request(`/businesses/${seg(id)}/pairing-codes`, {
      actor: actor(req),
    });
  }

  // El código en claro viaja una sola vez: que ningún proxy o navegador lo cachee.
  @Post('businesses/:id/pairing-codes')
  @Header('Cache-Control', 'no-store')
  createPairingCode(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: CreateComandaPairingCodeDto,
  ) {
    return this.comanda.request(`/businesses/${seg(id)}/pairing-codes`, {
      method: 'POST',
      body: dto.minutes !== undefined ? { minutes: dto.minutes } : {},
      actor: actor(req),
    });
  }

  @Post('cajas/:id/revoke')
  @HttpCode(200)
  revokeCaja(@Req() req: Request, @Param('id') id: string) {
    return this.comanda.request(`/cajas/${seg(id)}/revoke`, {
      method: 'POST',
      actor: actor(req),
    });
  }
}

const actor = (req: Request) => req.platformAdmin?.username;
const seg = (id: string) => encodeURIComponent(id);
