import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { get, latest } from '../../core/api';
import { Failure } from '../../core/failure';
import { Features } from '../../core/features';
import { tr } from '../../core/i18n';
import { thisMonth } from '../../core/today';
import { Header } from '../../shell/header';
import { HeaderAction } from '../../shell/header-action';
import {
  Button,
  Card,
  day,
  inMonthNamed,
  money,
  MoneyPipe,
  Pill,
  Skeleton,
  Stat,
  Stats,
  TimeChart,
  Toast,
} from '../../ui';
import { RemoveDialog, type Thing } from '../removal/removal';
import { TransactionList } from '../transactions/transaction-list';
import type { BankAccount, Category, Personal } from '../transactions/model';
import { BalanceDialog, NameDialog } from './account-dialogs';
import { detail } from './model';

type OneAccount = BankAccount & { chart: { dates: string[]; values: number[] } | null };

/** One bank account: its balance today and over time, this month, and its transactions. */
@Component({
  selector: 'app-account-page',
  imports: [
    BalanceDialog,
    Button,
    Card,
    Failure,
    Header,
    HeaderAction,
    MoneyPipe,
    NameDialog,
    Pill,
    RemoveDialog,
    Skeleton,
    Stat,
    Stats,
    TimeChart,
    TransactionList,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stack' },
  template: `
    <app-header [heading]="a()?.name ?? ('common.account' | transloco)">
      @if (a()?.canChange) {
        <button
          appMore
          icon="edit"
          [label]="'accounts.rename' | transloco"
          type="button"
          (click)="naming.set(true)"
        ></button>
      }
      @if (a()?.canChange) {
        <button
          appMore
          icon="edit"
          [label]="'accounts.changeBalance' | transloco"
          type="button"
          (click)="balancing.set(true)"
        ></button>
      }
      @if (a()?.canChange) {
        <button
          appMore
          icon="trash"
          [label]="'removal.removeAccount' | transloco"
          type="button"
          (click)="removing.set(true)"
        ></button>
      }
    </app-header>
    @if (data.error()) {
      <app-failure [of]="data" />
    }
    @if (a(); as a) {
      <ui-card [tint]="true">
        <ui-stats>
          <ui-stat [label]="'accounts.balanceToday' | transloco" data-testid="balance">
            @if (a.balance === null) {
              @if (a.canChange) {
                <button uiButton="link" type="button" (click)="balancing.set(true)">
                  {{ 'accounts.giveBalance' | transloco }}
                </button>
              } @else {
                –
              }
            } @else {
              {{ a.balance | money: '' : a.currency }}
            }
          </ui-stat>
          @if (a.level === 'full') {
            <ui-stat
              [label]="'accounts.incomeIn' | transloco: { month: month }"
              [class.up]="!!a.income"
              data-testid="income"
              >{{ a.income | money: 'sign' }}</ui-stat
            >
            <ui-stat
              [label]="'accounts.spendingIn' | transloco: { month: month }"
              [class.down]="!!a.expenses"
              data-testid="expenses"
              >{{ -(a.expenses ?? 0) | money: 'sign' }}</ui-stat
            >
          }
        </ui-stats>
        <p class="meta">
          {{ about(a) }}
          @if (a.business) {
            <ui-pill>{{ 'transactions.businessInline' | transloco }}</ui-pill>
          }
        </p>
        @if (a.currency !== 'PLN' && a.pln !== null) {
          <p class="meta">{{ 'accounts.inZlotyToday' | transloco: { amount: (a.pln | money) } }}</p>
        }
        @if (a.transfers) {
          <p class="meta" data-testid="transfers">
            {{
              'accounts.transfersIn'
                | transloco: { month: month, amount: (a.transfers | money: 'sign' : a.currency) }
            }}
          </p>
        }
        @if (a.duplicates) {
          <p class="meta" data-testid="duplicates">
            {{ 'accounts.duplicatesLeftOut' | transloco: { month: month, n: a.duplicates } }}
          </p>
        }
        @if (a.level !== 'full') {
          <p class="meta">{{ 'accounts.balanceOnly' | transloco }}</p>
        }
      </ui-card>
      @if (a.chart; as c) {
        <ui-card [heading]="'transactions.balance' | transloco">
          <ui-time-chart
            [label]="'accounts.balanceOverTime' | transloco"
            [name]="'transactions.balance' | transloco"
            [neutral]="true"
            [height]="240"
            [dates]="c.dates"
            [values]="c.values"
            [format]="format()"
          />
        </ui-card>
      }
      @if (a.level === 'full') {
        <app-transaction-list
          [account]="a.id"
          [accounts]="accounts.value() ?? []"
          [categories]="categories.value() ?? []"
          [people]="personal.value()?.people ?? []"
          (changed)="changed($event)"
        />
      }
      <app-balance-dialog
        [account]="a"
        [(open)]="balancing"
        (saved)="saved(tr('transactions.balanceSaved'))"
      />
      <app-name-dialog [account]="a" [(open)]="naming" (saved)="saved(tr('accounts.renamed'))" />
      <app-remove-dialog [thing]="thing()!" [(open)]="removing" (removed)="router.navigate(['/accounts'])" />
    } @else if (!data.error()) {
      <ui-card><ui-skeleton [block]="200" /></ui-card>
    }
  `,
})
export class AccountPage {
  readonly id = input.required<string>();
  protected readonly router = inject(Router);
  protected readonly tr = tr;
  private readonly toast = inject(Toast);
  protected readonly naming = signal(false);
  protected readonly balancing = signal(false);
  protected readonly removing = signal(false);
  protected readonly month = inMonthNamed(Number(thisMonth().slice(5, 7)) - 1);

  protected readonly data = get<OneAccount>(() => ({ url: `bank/accounts/${this.id()}` }));
  protected readonly a = latest(this.data);
  protected readonly accounts = get<BankAccount[]>(() => ({ url: 'bank/accounts' }));
  /** Only the list of a whole account asks for them. */
  private readonly whole = computed(() => this.a()?.level === 'full');
  private readonly budgeting = inject(Features).budgeting;
  protected readonly categories = get<Category[]>(() =>
    this.whole() && this.budgeting() ? { url: 'bank/categories' } : undefined,
  );
  protected readonly personal = get<Personal>(() =>
    this.whole() ? { url: 'bank/personal', query: { month: thisMonth() } } : undefined,
  );

  protected readonly thing = computed<Thing | null>(() => {
    const a = this.a();
    return a ? { kind: 'bank', id: a.id, name: a.name } : null;
  });
  protected readonly format = computed(() => {
    const currency = this.a()?.currency ?? 'PLN';
    return (x: number) => money(x, { currency });
  });

  /** The bank or cash, and where the known balance came from. */
  protected about(a: BankAccount): string {
    const source =
      a.balanceDate === null
        ? ''
        : a.balanceSource === 'file'
          ? tr('transactions.fromStatementOn', { day: day(a.balanceDate) })
          : tr('transactions.typedOn', { day: day(a.balanceDate) });
    return [detail(a, tr('transactions.cashInline')), source].filter(Boolean).join(' · ');
  }

  protected saved(message: string) {
    if (message) this.toast.success(message);
    this.data.reload();
    this.accounts.reload();
  }

  protected changed(message: string) {
    if (message) this.toast.success(message);
    this.data.reload();
    this.personal.reload();
  }
}
