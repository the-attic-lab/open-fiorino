import type { Routes } from '@angular/router';
import { signedIn } from './core/auth';
import { AGENT_WINDOW, currentAddress, oldLimitsAddress, oldSettingsAddress } from './core/old-address';
import { tr } from './core/i18n';
import { runsServer } from './core/server-admin';

export const routes: Routes = [
  {
    path: 'sign-in',
    title: tr('app.signIn'),
    loadComponent: () => import('./features/auth/auth.page').then((m) => m.AuthPage),
  },
  {
    path: 'invite/:token',
    title: tr('app.invite'),
    loadComponent: () => import('./features/auth/join.page').then((m) => m.JoinPage),
  },
  {
    path: 'access/:token',
    title: tr('auth.setNewPassword'),
    loadComponent: () => import('./features/auth/access.page').then((m) => m.AccessPage),
  },
  {
    path: 'start',
    title: tr('app.start'),
    canActivate: [signedIn],
    loadComponent: () => import('./features/start/start.page').then((m) => m.StartPage),
  },
  {
    path: '',
    canActivate: [signedIn],
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: tr('app.dashboard'),
        loadComponent: () => import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'investments',
        title: tr('common.investments'),
        loadChildren: () => import('./features/investments/investments.routes').then((m) => m.routes),
      },
      { path: 'operations', pathMatch: 'full', redirectTo: 'investments/operations' },
      { path: 'limits', pathMatch: 'full', redirectTo: 'investments/accounts' },
      {
        path: 'tax',
        pathMatch: 'full',
        title: tr('shell.taxes'),
        canActivate: [oldLimitsAddress],
        loadComponent: () => import('./features/tax/tax.page').then((m) => m.TaxPage),
      },
      { path: 'tax/pit-38', pathMatch: 'full', redirectTo: 'tax' },
      {
        path: 'reports',
        title: tr('app.reports'),
        loadComponent: () => import('./features/reports/reports.page').then((m) => m.ReportsPage),
      },
      { path: 'ask', pathMatch: 'full', redirectTo: AGENT_WINDOW },
      {
        path: 'budget',
        loadComponent: () => import('./features/budget/section').then((m) => m.BudgetSection),
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: tr('common.budget'),
            loadComponent: () => import('./features/budget/overview.page').then((m) => m.BudgetOverviewPage),
          },
          {
            path: 'spending',
            title: tr('common.spending'),
            loadComponent: () => import('./features/budget/spending.page').then((m) => m.SpendingPage),
          },
          { path: 'flow', pathMatch: 'full', redirectTo: '' },
        ],
      },
      { path: 'transactions/accounts', pathMatch: 'full', redirectTo: 'accounts' },
      {
        path: 'accounts',
        title: tr('app.bankAccounts'),
        loadComponent: () => import('./features/accounts/accounts.page').then((m) => m.AccountsPage),
      },
      {
        path: 'accounts/:id',
        title: tr('common.account'),
        loadComponent: () => import('./features/accounts/account.page').then((m) => m.AccountPage),
      },
      {
        path: 'accounts/deposits/new',
        title: tr('deposits.add'),
        loadComponent: () => import('./features/accounts/deposit-form.page').then((m) => m.DepositFormPage),
      },
      {
        path: 'accounts/deposits/:id',
        title: tr('deposits.one'),
        loadComponent: () => import('./features/accounts/deposit.page').then((m) => m.DepositPage),
      },
      {
        path: 'accounts/deposits/:id/edit',
        title: tr('deposits.edit'),
        loadComponent: () => import('./features/accounts/deposit-form.page').then((m) => m.DepositFormPage),
      },
      {
        path: 'transactions/rules',
        redirectTo: 'envelopes',
      },
      {
        path: 'transactions',
        title: tr('common.transactions'),
        loadComponent: () =>
          import('./features/transactions/transactions.page').then((m) => m.TransactionsPage),
      },
      {
        path: 'envelopes',
        title: tr('common.envelopes'),
        loadComponent: () => import('./features/envelopes/envelopes.page').then((m) => m.EnvelopesPage),
        canDeactivate: [(page: { mayLeave(): boolean }) => page.mayLeave()],
      },
      {
        path: 'bills',
        title: tr('bills.heading'),
        loadComponent: () => import('./features/bills/section').then((m) => m.BillsSection),
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: tr('bills.heading'),
            loadComponent: () => import('./features/bills/calendar.page').then((m) => m.CalendarPage),
          },
          {
            path: 'regular',
            title: tr('common.regularPayments'),
            loadComponent: () => import('./features/bills/regular.page').then((m) => m.RegularPage),
          },
          { path: 'balance', pathMatch: 'full', redirectTo: '' },
        ],
      },
      {
        path: 'businesses',
        title: tr('app.businesses'),
        loadComponent: () => import('./features/business/business.page').then((m) => m.BusinessPage),
      },
      {
        path: 'import',
        title: tr('app.import'),
        loadComponent: () => import('./features/import/import.page').then((m) => m.ImportPage),
      },
      {
        path: 'import/bank',
        title: tr('bankSync.heading'),
        loadComponent: () => import('./features/import/bank-return.page').then((m) => m.BankReturnPage),
      },
      {
        path: 'loans',
        title: tr('common.loans'),
        loadComponent: () => import('./features/loans/loans.page').then((m) => m.LoansPage),
      },
      {
        path: 'loans/settings',
        title: tr('loans.settings'),
        loadComponent: () => import('./features/loans/settings.page').then((m) => m.DebtSettingsPage),
      },
      {
        path: 'loans/plan',
        title: tr('app.payoffPlan'),
        loadComponent: () => import('./features/loans/payoff.page').then((m) => m.PayoffPage),
      },
      {
        path: 'loans/new',
        title: tr('common.addLoan'),
        loadComponent: () => import('./features/loans/loan-form.page').then((m) => m.LoanFormPage),
      },
      {
        path: 'loans/:id/edit',
        title: tr('app.editLoan'),
        loadComponent: () => import('./features/loans/loan-form.page').then((m) => m.LoanFormPage),
      },
      {
        path: 'loans/:id',
        title: tr('common.loan'),
        loadComponent: () => import('./features/loans/loan.page').then((m) => m.LoanPage),
      },
      {
        path: 'things',
        title: tr('things.title'),
        loadComponent: () => import('./features/things/things.page').then((m) => m.ThingsPage),
      },
      {
        path: 'things/new',
        title: tr('things.add'),
        loadComponent: () => import('./features/things/thing-form.page').then((m) => m.ThingFormPage),
      },
      {
        path: 'things/:id/edit',
        title: tr('things.edit'),
        loadComponent: () => import('./features/things/thing-form.page').then((m) => m.ThingFormPage),
      },
      {
        path: 'help',
        title: tr('settings.help'),
        loadComponent: () => import('./features/settings/help.page').then((m) => m.HelpPage),
      },
      {
        path: 'settings',
        pathMatch: 'full',
        title: tr('shell.appSettings'),
        canActivate: [oldSettingsAddress],
        loadComponent: () => import('./features/settings/settings.page').then((m) => m.SettingsPage),
      },
      {
        path: 'settings/account',
        title: tr('settings.yourAccount'),
        loadComponent: () => import('./features/settings/account.page').then((m) => m.AccountPage),
      },
      {
        path: 'admin',
        canActivate: [runsServer],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'system' },
          {
            path: 'system',
            title: tr('admin.system'),
            loadComponent: () => import('./features/admin/system.page').then((m) => m.SystemPage),
          },
        ],
      },
      // The settings of the pillars stood here before they moved to the screens they are about.
      { path: 'settings/savings', pathMatch: 'full', redirectTo: 'savings' },
      { path: 'settings/investing', pathMatch: 'full', redirectTo: 'investments/settings' },
      { path: 'settings/debts', pathMatch: 'full', redirectTo: 'loans/settings' },
      {
        path: 'savings',
        pathMatch: 'full',
        title: tr('savings.settings'),
        loadComponent: () => import('./features/savings/settings.page').then((m) => m.SavingSettingsPage),
      },
      {
        path: 'savings/50-30-20',
        title: '50/30/20',
        loadComponent: () => import('./features/savings/split.page').then((m) => m.SplitPage),
      },
      {
        path: 'savings/jars',
        title: tr('common.jars'),
        loadComponent: () => import('./features/savings/jars.page').then((m) => m.JarsPage),
      },
      {
        path: 'household',
        title: tr('app.household'),
        loadComponent: () => import('./features/household/household.page').then((m) => m.HouseholdPage),
      },
      { path: 'badges', pathMatch: 'full', redirectTo: 'crest' },
      {
        path: 'crest',
        title: tr('badges.myCrest'),
        loadComponent: () => import('./features/badges/crest.page').then((m) => m.CrestPage),
      },
      {
        path: 'badges/invitation',
        title: tr('badges.inInvitations'),
        loadComponent: () => import('./features/badges/profile.page').then((m) => m.ProfilePage),
      },
      {
        path: 'not-found',
        title: tr('core.notFound'),
        loadComponent: () => import('./features/not-found/not-found.page').then((m) => m.NotFoundPage),
      },
    ],
  },
  {
    path: '**',
    redirectTo: ({ url, queryParams }) =>
      currentAddress(
        url.map((s) => s.path),
        queryParams,
      ),
  },
];
