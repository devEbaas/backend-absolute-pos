import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';
import { ComandaAdminModule } from '../comanda-admin/comanda-admin.module';

// Cobranza INFORMATIVA (registro de pagos de cada negocio). No exporta nada a
// propósito: licencias, devices, sync y auth NO deben leer estas tablas —
// un pago atrasado nunca bloquea un negocio ni sus cajas.
@Module({
  imports: [ComandaAdminModule],
  controllers: [BillingController],
  providers: [BillingService, PlatformAdminGuard],
})
export class BillingModule {}
