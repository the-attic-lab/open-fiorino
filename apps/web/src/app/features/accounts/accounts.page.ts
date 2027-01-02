import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { get, latest } from '../../core/api';
import { Auth } from '../../core/auth';
import { Failure } from '../../core/failure';
import { Features } from '../../core/features';
import { tr } from '../../core/i18n';
import { thisMonth } from '../../core/today';
import { Header } from '../../shell/header';
import { HeaderAction } from '../../shell/header-action';
import {
  Button,
  Card,
  Empty,
  inMonthNamed,
  MoneyPipe,
  Pill,
  Skeleton,
  Sort,
  SortHead,
  Stat,
  Stats,
  Table,
  Toast,
} from '../../ui';
import { SignsCard } from '../badges/sign';
import { RemovedNotice } from '../removal/removal';
import type { BankAccount } from '../transactions/model';
import { BalanceDialog } from './account-dialogs';
import { DepositsCard } from './deposits-card';
import { detail, summary } from './model';

/** Every bank account with its balance and this month, and above them the home's money. */
@Component({
  selector: 'app-accounts-page',
  imports: [
    BalanceDialog,
    Button,
    DepositsCard,
    Card,
    Empty,
    Failure,
    Header,
    HeaderAction,
    MoneyPipe,
    Pill,
    RemovedNotice,
    RouterLink,
    SignsCard,
    Skeleton,
    SortHead,
    Stat,
    Stats,
    Table,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stack' },
  template: `
    <app-header [heading]="'common.accounts' | transloco">
      @if (!budgeting()) {
        <a
          appMore
          icon="transactions"
          [label]="'accounts.allTransactions' | transloco"
          routerLink="/transactions"
        ></a>
      }
      @if (canImport()) {
        <a
          appMore
          icon="import"
          [label]="'common.uploadStatement' | transloco"
          routerLink="/import"
          [queryParams]="{ from: 'bank' }"
        ></a>
      }
    </app-header>
    <app-removed-notice kind="bank" (restored)="list.reload()" />
    @if (list.error()) {
      <app-failure [of]="list" />
    }
    @if (accounts(); as all) {
      @if (all.length) {
        @if (sums(); as s) {
          <ui-card [tint]="true">
            <ui-stats>
              <ui-stat [label]="'accounts.totalOnAccounts' | transloco" data-testid="total">{{
                s.total | money
              }}</ui-stat>
              <ui-stat
                [label]="'accounts.incomeIn' | transloco: { month: month }"
                [class.up]="s.income > 0"
                data-testid="income"
                >{{ s.income | money: 'sign' }}</ui-stat
              >
              <ui-stat
                [label]="'accounts.spendingIn' | transloco: { month: month }"
                [class.down]="s.expenses > 0"
                data-testid="expenses"
                >{{ -s.expenses | money: 'sign' }}</ui-stat
              >
            </ui-stats>
            @if (s.missing.length) {
              <p class="meta">
                {{ 'accounts.leftOutNoBalance' | transloco: { names: s.missing.join(', ') } }}
              </p>
            }
            @if (s.business.length) {
              <p class="meta">
                {{ 'accounts.leftOutBusiness' | transloco: { names: s.business.join(', ') } }}
              </p>
            }
          </ui-card>
        }
        <ui-card>
          <ui-table class="compact clickable">
            <table>
              <thead>
                <tr>
                  <th scope="col" [uiSort]="sort" key="name">{{ 'common.account' | transloco }}</th>
                  <th scope="col" class="right extra" [uiSort]="sort" key="income" down>
                    {{ 'accounts.incomeIn' | transloco: { month: month } }}
                  </th>
                  <th scope="col" class="right extra" [uiSort]="sort" key="expenses" down>
                    {{ 'accounts.spendingIn' | transloco: { month: month } }}
                  </th>
                  <th scope="col" class="right" [uiSort]="sort" key="balance" down>
                    {{ 'transactions.balance' | transloco }}
                  </th>
                  @if (foreign()) {
                    <th scope="col" class="right extra" [uiSort]="sort" key="pln" down>
                      {{ 'transactions.inZloty' | transloco }}
                    </th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (a of sorted(); track a.id) {
                  <tr>
                    <th scope="row" class="lead">
                      <a class="open" [routerLink]="['/accounts', a.id]">{{ a.name }}</a>
                      @if (a.business) {
                        <ui-pill>{{ 'transactions.businessInline' | transloco }}</ui-pill>
                      }
                      @if (detailOf(a); as d) {
                        <span class="sub">{{ d }}</span>
                      }
                    </th>
                    <td class="right nowrap extra" [class.up]="!!a.income">
                      {{ a.income ? (a.income | money: 'sign') : '–' }}
                    </td>
                    <td class="right nowrap extra" [class.down]="!!a.expenses">
                      {{ a.expenses ? (-a.expenses | money: 'sign') : '–' }}
                    </td>
                    <td class="right nowrap key">
                      @if (a.balance === null) {
                        @if (a.canChange) {
                          <button uiButton="link" class="lift" type="button" (click)="setBalance(a)">
                            {{ 'accounts.giveBalance' | transloco }}
                          </button>
                        } @else {
                          –
                        }
                      } @else {
                        {{ a.balance | money: '' : a.currency }}
                      }
                    </td>
                    @if (foreign()) {
                      <td class="right nowrap extra">{{ a.pln | money }}</td>
                    }
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" class="lead" data-testid="sum-label">
                    {{
                      (sums().business.length ? 'accounts.totalWithoutBusiness' : 'common.total') | transloco
                    }}
                  </th>
                  <td class="right nowrap extra" data-testid="sum-income">
                    {{ sums().income | money: 'sign' }}
                  </td>
                  <td class="right nowrap extra" data-testid="sum-expenses">
                    {{ -sums().expenses | money: 'sign' }}
                  </td>
                  <td class="right nowrap key" data-testid="sum">{{ sums().total | money }}</td>
                  @if (foreign()) {
                    <td class="extra"></td>
                  }
                </tr>
              </tfoot>
            </table>
          </ui-table>
        </ui-card>
      } @else {
        <ui-card>
          <ui-empty
            scene="accounts"
            [heading]="'transactions.noAccounts' | transloco"
            [text]="'transactions.noAccountsText' | transloco"
          >
            @if (canImport()) {
              <a uiButton routerLink="/import" [queryParams]="{ from: 'bank' }">{{
                'common.uploadStatement' | transloco
              }}</a>
            }
          </ui-empty>
        </ui-card>
      }
      <app-deposits-card />
      <app-signs-card [of]="['safetyCushion', 'city']" />
    } @else if (!list.error()) {
      <ui-card><ui-skeleton [block]="200" /></ui-card>
    }
    @if (picked(); as a) {
      <app-balance-dialog [account]="a" [(open)]="editing" (saved)="saved()" />
    }
  `,
  styles: `
    .lift {
      position: relative;
      z-index: 1;
    }
  `,
})
export class AccountsPage {
  protected readonly canImport = inject(Auth).canImport;
  /** Without a budget all transactions are not in the menu, so they open from here. */
  protected readonly budgeting = inject(Features).budgeting;
  private readonly toast = inject(Toast);
  protected readonly list = get<BankAccount[]>(() => ({ url: 'bank/accounts' }));
  protected readonly accounts = latest(this.list);
  protected readonly sort = new Sort();
  protected readonly month = inMonthNamed(Number(thisMonth().slice(5, 7)) - 1);
  protected readonly sums = computed(() => summary(this.accounts() ?? []));
  /** A column in zloty only when some account is not. */
  protected readonly foreign = computed(() => (this.accounts() ?? []).some((a) => a.currency !== 'PLN'));
  protected readonly sorted = computed(() =>
    this.sort.rows(this.accounts() ?? [], { balance: (a) => a.pln ?? a.balance }),
  );
  protected readonly picked = signal<BankAccount | null>(null);
  protected readonly editing = signal(false);

  protected detailOf = (a: BankAccount) => detail(a, tr('transactions.cashInline'));

  protected setBalance(a: BankAccount) {
    this.picked.set(a);
    this.editing.set(true);
  }

  protected saved() {
    this.toast.success(tr('transactions.balanceSaved'));
    this.list.reload();
  }
}
