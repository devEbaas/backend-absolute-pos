import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { throttlerOptions } from './common/throttle/throttle';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { BusinessesModule } from './businesses/businesses.module';
import { DevicesModule } from './devices/devices.module';
import { LicensesModule } from './licenses/licenses.module';
import { ProductsModule } from './products/products.module';
import { SyncModule } from './sync/sync.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { InventoryModule } from './inventory/inventory.module';
import { CashModule } from './cash/cash.module';
import { SalesModule } from './sales/sales.module';
import { PromotionsModule } from './promotions/promotions.module';
import { QuotesModule } from './quotes/quotes.module';
import { PlatformAdminsModule } from './platform-admins/platform-admins.module';
import { MetricsModule } from './metrics/metrics.module';
import { ReportsModule } from './reports/reports.module';
import { BusinessSettingsModule } from './business-settings/business-settings.module';
import { DemoRequestsModule } from './demo-requests/demo-requests.module';
import { OfflineLicensesModule } from './offline-licenses/offline-licenses.module';
import { WebQuoteRequestsModule } from './web-quote-requests/web-quote-requests.module';
import { ComandaAdminModule } from './comanda-admin/comanda-admin.module';
import { ImageDevicesModule } from './image-devices/image-devices.module';
import { AppsModule } from './apps/apps.module';
import { BillingModule } from './billing/billing.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot(throttlerOptions()),
    PrismaModule,
    HealthModule,
    PlatformAdminsModule,
    BusinessesModule,
    DevicesModule,
    LicensesModule,
    ProductsModule,
    SyncModule,
    AuthModule,
    UsersModule,
    InventoryModule,
    CashModule,
    SalesModule,
    PromotionsModule,
    QuotesModule,
    MetricsModule,
    ReportsModule,
    BusinessSettingsModule,
    DemoRequestsModule,
    OfflineLicensesModule,
    WebQuoteRequestsModule,
    ComandaAdminModule,
    ImageDevicesModule,
    AppsModule,
    BillingModule,
  ],
})
export class AppModule {}
