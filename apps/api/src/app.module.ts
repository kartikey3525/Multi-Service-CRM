import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { HealthController } from './health.controller';
import { StructuredLoggerMiddleware } from './common/structured-logger.middleware';
import { DatabaseLifecycle } from './database';
import { IdentityModule } from './modules/identity/identity.module';
import { PartnersModule } from './modules/partners/partners.module';
import { FilesModule } from './modules/files/files.module';
import { BillingModule } from './modules/billing/billing.module';
import { CatalogueModule } from './modules/catalogue/catalogue.module';
import { OrdersModule } from './modules/orders/orders.module';
import { CrmModule } from './modules/crm/crm.module';
import { SupportModule } from './modules/support/support.module';
import { NotificationModule } from './modules/notifications/notification.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ContentModule } from './modules/content/content.module';
import { CompanySettingsModule } from './modules/settings/company-settings.module';
import { ToolsModule } from './modules/tools/tools.module';
import { RequestMetrics } from './common/request-metrics';

@Module({
  imports: [
    IdentityModule,
    PartnersModule,
    FilesModule,
    BillingModule,
    CatalogueModule,
    OrdersModule,
    CrmModule,
    SupportModule,
    NotificationModule,
    ReportsModule,
    ContentModule,
    CompanySettingsModule,
    ToolsModule,
  ],
  controllers: [HealthController],
  providers: [StructuredLoggerMiddleware, DatabaseLifecycle, RequestMetrics],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(StructuredLoggerMiddleware).forRoutes('*');
  }
}
