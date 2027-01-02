import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { get } from '../../core/api';
import { Auth } from '../../core/auth';
import { Features } from '../../core/features';
import { today } from '../../core/today';
import { Header } from '../../shell/header';
import { HeaderAction } from '../../shell/header-action';
import {
  Card,
  Details,
  duplicatesText,
  longMonth,
  MoneyPipe,
  noRateText,
  Notice,
  Stat,
  Stats,
  Toast,
} from '../../ui';
import { AddTransactionDialog } from './add-transaction-dialog';
import { AssignPanel } from './assign-panel';
import { type BankAccount, type Category, type Personal } from './model';
import { TransactionList } from './transaction-list';

@Component({
  selector: 'app-transactions-page',
  imports: [
    AddTransactionDialog,
    AssignPanel,
    Card,
    Details,
    Header,
    HeaderAction,
    MoneyPipe,
    Notice,
    RouterLink,
    Stat,
    Stats,
    TransactionList,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transactions.page.html',
  styles: `
    .people {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .people li {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding-block: 8px;
    }
  `,
})
export class TransactionsPage {
  protected readonly canWrite = inject(Auth).canWrite;
  protected readonly canImport = inject(Auth).canImport;
  /** Without a budget the screen shows no categories, nor asks for any. */
  protected readonly budgeting = inject(Features).budgeting;
  private readonly toast = inject(Toast);
  protected readonly adding = signal(false);
  /** Raised for the "Przypisz" panel when transactions changed outside it. */
  protected readonly version = signal(0);
  private readonly list = viewChild(TransactionList);

  protected readonly accounts = get<BankAccount[]>(() => ({ url: 'bank/accounts' }));
  protected readonly writableAccounts = computed(() =>
    (this.accounts.value() ?? []).filter((a) => a.canChange),
  );
  protected readonly categories = get<Category[]>(() =>
    this.budgeting() ? { url: 'bank/categories' } : undefined,
  );
  protected readonly personal = get<Personal>(() => ({
    url: 'bank/personal',
    query: { month: (this.list()?.filters().from || today()).slice(0, 7) },
  }));

  protected readonly noRateText = noRateText;
  protected readonly duplicatesText = duplicatesText;
  protected readonly longMonth = longMonth;

  /** After a change in the list, which reads itself again. */
  protected refresh(message: string) {
    this.version.update((v) => v + 1);
    this.changed(message);
  }

  /** After a change outside the list: the "Przypisz" panel or a new transaction. */
  protected reload(message = '', fromPanel = false) {
    if (!fromPanel) this.version.update((v) => v + 1);
    this.list()?.reload();
    this.changed(message);
  }

  private changed(message: string) {
    if (message) this.toast.success(message);
    this.accounts.reload();
    this.personal.reload();
  }
}
