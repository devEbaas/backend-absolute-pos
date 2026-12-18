import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  PipeTransform,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';
import {
  BILLING_APPS,
  type BillingApp,
  BillingService,
} from './billing.service';
import { UpsertBillingPlanDto } from './dto/upsert-billing-plan.dto';
import { CreateBillingPaymentDto } from './dto/create-billing-payment.dto';
import { VoidBillingPaymentDto } from './dto/void-billing-payment.dto';
import { ListBillingSummaryQuery } from './dto/list-billing-summary.query';

class ParseBillingAppPipe implements PipeTransform<string, BillingApp> {
  transform(value: string): BillingApp {
    if (!(BILLING_APPS as readonly string[]).includes(value)) {
      throw new BadRequestException(
        `app debe ser una de: ${BILLING_APPS.join(', ')}`,
      );
    }
    return value as BillingApp;
  }
}

class ParseBusinessIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const id = value.trim();
    if (!id || id.length > 100) {
      throw new BadRequestException('businessId inválido');
    }
    return id;
  }
}

// Registro de pagos de cada negocio (admin móvil). Solo JWT de platform admin
// (no master key): así cada pago y anulación queda con quién lo hizo.
// Informativo: no bloquea nada.
@ApiTags('admin/billing')
@ApiBearerAuth('bearer')
@UseGuards(PlatformAdminGuard)
@Controller('admin/billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('summary')
  summary(@Query() query: ListBillingSummaryQuery) {
    return this.billing.summary(query.app);
  }

  @Get('accounts/:app/:businessId')
  getAccount(
    @Param('app', ParseBillingAppPipe) app: BillingApp,
    @Param('businessId', ParseBusinessIdPipe) businessId: string,
  ) {
    return this.billing.getAccount(app, businessId);
  }

  @Put('accounts/:app/:businessId/plan')
  upsertPlan(
    @Req() req: Request,
    @Param('app', ParseBillingAppPipe) app: BillingApp,
    @Param('businessId', ParseBusinessIdPipe) businessId: string,
    @Body() dto: UpsertBillingPlanDto,
  ) {
    return this.billing.upsertPlan(app, businessId, dto, actor(req));
  }

  @Post('accounts/:app/:businessId/payments')
  createPayment(
    @Req() req: Request,
    @Param('app', ParseBillingAppPipe) app: BillingApp,
    @Param('businessId', ParseBusinessIdPipe) businessId: string,
    @Body() dto: CreateBillingPaymentDto,
  ) {
    return this.billing.createPayment(app, businessId, dto, actor(req));
  }

  @Post('payments/:id/void')
  @HttpCode(200)
  voidPayment(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: VoidBillingPaymentDto,
  ) {
    return this.billing.voidPayment(id, dto.reason, actor(req));
  }
}

const actor = (req: Request) => req.platformAdmin?.username;
