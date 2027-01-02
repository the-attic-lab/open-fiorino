import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AccountModule } from './account/account.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BadgesModule } from './badges/badges.module.js';
import { ChangesInterceptor } from './badges/changes.interceptor.js';
import { BankModule } from './bank/bank.module.js';
import { BankSyncModule } from './bank-sync/bank-sync.module.js';
import { BudgetModule } from './budget/budget.module.js';
import { BillsModule } from './bills/bills.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { OnceInterceptor } from './common/once.js';
import { DbModule } from './db/db.module.js';
import { EnvelopesModule } from './envelopes/envelopes.module.js';
import { HealthController } from './health.controller.js';
import { ProjectController } from './project.controller.js';
import { ImportsModule } from './imports/imports.module.js';
import { InvestmentsModule } from './investments/investments.module.js';
import { LoansModule } from './loans/loans.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { TaxModule } from './tax/tax.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { MailModule } from './mail/mail.module.js';
import { SavingsModule } from './savings/savings.module.js';
import { BusinessModule } from './business/business.module.js';
import { LayoutModule } from './layout/layout.module.js';
import { HouseholdModule } from './household/household.module.js';
import { SearchModule } from './search/search.module.js';
import { RemindersModule } from './reminders/reminders.module.js';
import { BackupsModule } from './backups/backups.module.js';
import { ThingsModule } from './things/things.module.js';
import { DepositsModule } from './deposits/deposits.module.js';
import { AdminModule } from './admin/admin.module.js';

@Module({
  imports: [
    DbModule,
    AuthModule,
    BadgesModule,
    ImportsModule,
    InvestmentsModule,
    McpModule,
    LoansModule,
    BankModule,
    BankSyncModule,
    AccountModule,
    EnvelopesModule,
    DashboardModule,
    TaxModule,
    ReportsModule,
    BillsModule,
    BudgetModule,
    MailModule,
    SavingsModule,
    BusinessModule,
    LayoutModule,
    HouseholdModule,
    SearchModule,
    RemindersModule,
    BackupsModule,
    ThingsModule,
    DepositsModule,
    AdminModule,
  ],
  controllers: [HealthController, ProjectController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: OnceInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ChangesInterceptor },
  ],
})
export class AppModule {}
