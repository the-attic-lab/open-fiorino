import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api, get, latest } from '../../core/api';
import { Failure } from '../../core/failure';
import { tr } from '../../core/i18n';
import { Submit } from '../../core/submit';
import { today } from '../../core/today';
import { Header } from '../../shell/header';
import { HeaderAction } from '../../shell/header-action';
import {
  Actions,
  Button,
  Card,
  Choices,
  DayPipe,
  Details,
  Dialog,
  Facts,
  Field,
  Form,
  MoneyPipe,
  Notice,
  type Option,
  Segmented,
  Skeleton,
  Stat,
  Stats,
  UiInput,
  Toast,
  UiNumber,
} from '../../ui';
import {
  CAPITALIZATION_NAMES,
  CAPITALIZATIONS,
  type Capitalization,
  type Deposit,
  type DepositTransfer,
  endDefaults,
  type Outcome,
  OUTCOMES,
  ownerText,
  rateText,
  statusText,
  transferText,
} from './deposit-model';

/** One term deposit: what it is worth today, its terms and transfers, and what happened at its end. */
@Component({
  selector: 'app-deposit-page',
  imports: [
    Actions,
    Button,
    Card,
    Choices,
    DayPipe,
    Details,
    Dialog,
    Facts,
    Failure,
    Field,
    Form,
    FormsModule,
    Header,
    HeaderAction,
    MoneyPipe,
    Notice,
    RouterLink,
    Segmented,
    Skeleton,
    Stat,
    Stats,
    TranslocoPipe,
    UiInput,
    UiNumber,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stack' },
  template: `
    <app-header [heading]="d()?.bank ?? ('deposits.one' | transloco)">
      @if (d()?.canChange) {
        <a
          appMore
          icon="edit"
          [label]="'deposits.edit' | transloco"
          [routerLink]="['/accounts/deposits', id(), 'edit']"
        ></a>
      }
      @if (d()?.canChange) {
        <button
          appMore
          icon="trash"
          [label]="'deposits.remove' | transloco"
          type="button"
          (click)="removing.set(true)"
        ></button>
      }
    </app-header>
    @if (data.error()) {
      <app-failure [of]="data" />
    }
    @if (d(); as d) {
      @if (d.full; as f) {
        @if (d.status === 'waiting') {
          <ui-notice kind="warning" data-testid="waiting">
            {{ 'deposits.waitingNotice' | transloco: { day: (d.endOn | day) } }}
          </ui-notice>
        }
        <ui-card [tint]="true">
          <ui-stats>
            <ui-stat [label]="'deposits.valueToday' | transloco" data-testid="value">
              {{ d.value === null ? '–' : (d.value | money: '' : d.currency) }}
            </ui-stat>
            <ui-stat [label]="'deposits.earned' | transloco" class="up" data-testid="earned">
              {{ f.earned === null ? '–' : (f.earned | money: 'sign' : d.currency) }}
            </ui-stat>
            <ui-stat [label]="'deposits.atEnd' | transloco" data-testid="at-end">
              {{ f.outlook.atEnd | money: '' : d.currency }}
            </ui-stat>
          </ui-stats>
          <p class="meta">{{ line(d) }}</p>
          @if (d.currency !== 'PLN' && d.pln !== null) {
            <p class="meta">{{ 'accounts.inZlotyToday' | transloco: { amount: (d.pln | money) } }}</p>
          }
          @if (d.canChange && d.status !== 'closed') {
            <ui-actions>
              <button uiButton type="button" (click)="startEnd(d)" data-testid="end">
                {{ 'deposits.endIt' | transloco }}
              </button>
            </ui-actions>
          }
        </ui-card>

        <ui-card [heading]="'deposits.terms' | transloco">
          <dl uiFacts>
            <dt>{{ 'deposits.amount' | transloco }}</dt>
            <dd>{{ f.amount | money: '' : d.currency }}</dd>
            <dt>{{ 'deposits.rate' | transloco }}</dt>
            <dd>{{ rate(f.rate) }}</dd>
            <dt>{{ 'deposits.capitalization' | transloco }}</dt>
            <dd>{{ capitalizationName(f.capitalization) }}</dd>
            <dt>{{ 'deposits.startOn' | transloco }}</dt>
            <dd>{{ f.startOn | day }}</dd>
            <dt>{{ 'deposits.endOn' | transloco }}</dt>
            <dd>{{ d.endOn | day }}</dd>
            <dt>{{ 'deposits.interest' | transloco }}</dt>
            <dd>{{ f.outlook.interest | money: '' : d.currency }}</dd>
            <dt>{{ 'deposits.tax' | transloco }}</dt>
            <dd>{{ -f.outlook.tax | money: 'sign' : d.currency }}</dd>
            <dt>{{ 'deposits.atEnd' | transloco }}</dt>
            <dd class="total">{{ f.outlook.atEnd | money: '' : d.currency }}</dd>
            @if (f.outcome) {
              <dt>{{ 'deposits.received' | transloco }}</dt>
              <dd data-testid="received">
                {{ f.received | money: '' : d.currency }}
                <span class="meta">{{ statusOf(d) }}</span>
              </dd>
            }
          </dl>
          <ui-details [label]="'common.howWeCount' | transloco">
            <p>{{ 'deposits.howWeCount' | transloco }}</p>
            <p>{{ 'deposits.howTax' | transloco }}</p>
            <p>{{ 'deposits.howAfterEnd' | transloco }}</p>
          </ui-details>
        </ui-card>

        <ui-card [heading]="'deposits.transfers' | transloco" data-testid="transfers">
          <dl uiFacts>
            <dt>{{ 'deposits.startTransfer' | transloco }}</dt>
            <dd data-testid="start-tx">
              {{ f.startTx ? transfer(f.startTx) : ('deposits.noTransfer' | transloco) }}
            </dd>
            @if (f.outcome) {
              <dt>{{ 'deposits.endTransfer' | transloco }}</dt>
              <dd data-testid="end-tx">
                {{ f.endTx ? transfer(f.endTx) : ('deposits.noTransfer' | transloco) }}
              </dd>
            }
          </dl>
          <p class="meta">{{ 'deposits.transfersText' | transloco }}</p>
        </ui-card>

        @if (f.renewedFrom || f.renewedTo) {
          <ui-actions>
            @if (f.renewedFrom) {
              <a uiButton="link" [routerLink]="['/accounts/deposits', f.renewedFrom]">{{
                'deposits.previous' | transloco
              }}</a>
            }
            @if (f.renewedTo) {
              <a uiButton="link" [routerLink]="['/accounts/deposits', f.renewedTo]">{{
                'deposits.next' | transloco
              }}</a>
            }
          </ui-actions>
        }
        @if (d.canChange && f.outcome) {
          <form [uiForm]="undo" (submitted)="reopen(d)">
            <ui-actions>
              <button uiButton="link" [busy]="undo.busy()" data-testid="reopen">
                {{ 'deposits.reopen' | transloco }}
              </button>
            </ui-actions>
          </form>
        }

        <ui-dialog [heading]="'deposits.endHeading' | transloco: { bank: d.bank }" [(open)]="ending">
          <form [uiForm]="end" (submitted)="finish(d)">
            <ui-segmented
              [label]="'deposits.outcome' | transloco"
              [options]="outcomes"
              [value]="outcome()"
              (valueChange)="choose(d, $event)"
            />
            <p class="meta">{{ outcomeText() }}</p>
            <div class="form-grid">
              <ui-field
                [label]="
                  (outcome() === 'renewed' ? 'deposits.renewedOnField' : 'deposits.closedOn') | transloco
                "
              >
                <input uiInput type="date" name="closedOn" required [(ngModel)]="closedOn" />
              </ui-field>
              <ui-field
                [label]="
                  (outcome() === 'renewed' ? 'deposits.renewedAmount' : 'deposits.received') | transloco
                "
                [suffix]="d.currency"
              >
                <input
                  uiInput
                  uiNumber
                  name="received"
                  min="0"
                  step="0.01"
                  inputmode="decimal"
                  required
                  [(ngModel)]="received"
                />
              </ui-field>
              @if (outcome() === 'renewed') {
                <ui-field [label]="'deposits.rateField' | transloco" suffix="%">
                  <input
                    uiInput
                    uiNumber
                    name="renewal.rate"
                    min="0"
                    max="100"
                    step="0.01"
                    inputmode="decimal"
                    required
                    [(ngModel)]="newRate"
                  />
                </ui-field>
                <ui-field [label]="'deposits.months' | transloco">
                  <input
                    uiInput
                    uiNumber
                    name="renewal.months"
                    min="1"
                    max="600"
                    step="1"
                    inputmode="numeric"
                    required
                    [(ngModel)]="newMonths"
                  />
                </ui-field>
                <ui-field [label]="'deposits.capitalization' | transloco">
                  <select uiInput name="renewal.capitalization" [(ngModel)]="newCapitalization">
                    @for (c of capitalizations; track c.value) {
                      <option [ngValue]="c.value">{{ c.label }}</option>
                    }
                  </select>
                </ui-field>
              }
            </div>
            @if (outcome() !== 'renewed') {
              <p class="label">{{ 'deposits.endTransfer' | transloco }}</p>
              @if (endOptions().length > 1) {
                <ui-choices
                  [label]="'deposits.endTransfer' | transloco"
                  [options]="endOptions()"
                  [value]="endTxId()"
                  (valueChange)="pickEnd($event)"
                />
              } @else {
                <p class="meta" data-testid="no-end-transfer">{{ 'deposits.noTransferBack' | transloco }}</p>
              }
            }
            <ui-actions>
              <button uiButton [busy]="end.busy()">{{ 'common.save' | transloco }}</button>
              <button uiButton="link" type="button" (click)="ending.set(false)">
                {{ 'common.cancel' | transloco }}
              </button>
            </ui-actions>
          </form>
        </ui-dialog>
      } @else {
        <ui-card [tint]="true">
          <ui-stats>
            <ui-stat [label]="'deposits.valueToday' | transloco" data-testid="value">
              {{ d.value === null ? '–' : (d.value | money: '' : d.currency) }}
            </ui-stat>
          </ui-stats>
          <p class="meta">{{ 'deposits.balanceOnly' | transloco }}</p>
        </ui-card>
      }
      <ui-dialog [heading]="'deposits.removeQuestion' | transloco: { bank: d.bank }" [(open)]="removing">
        <form [uiForm]="removal" (submitted)="remove(d)">
          <p>{{ 'deposits.removeText' | transloco }}</p>
          <ui-actions>
            <button uiButton="danger" [busy]="removal.busy()">
              {{ 'common.confirmRemove' | transloco }}
            </button>
            <button uiButton="link" type="button" (click)="removing.set(false)">
              {{ 'common.cancel' | transloco }}
            </button>
          </ui-actions>
        </form>
      </ui-dialog>
    } @else if (!data.error()) {
      <ui-card><ui-skeleton [block]="200" /></ui-card>
    }
  `,
  styles: `
    ui-segmented {
      display: block;
      margin-bottom: 8px;
    }
    .label {
      margin: 16px 0 8px;
      font-weight: 500;
    }
  `,
})
export class DepositPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  protected readonly data = get<Deposit>(() => ({ url: `deposits/${this.id()}` }));
  protected readonly d = latest(this.data);
  private readonly toast = inject(Toast);
  protected readonly removing = signal(false);
  protected readonly ending = signal(false);
  protected readonly removal = new Submit();
  protected readonly end = new Submit();
  protected readonly undo = new Submit();
  protected readonly rate = rateText;
  protected readonly outcomes = OUTCOMES;
  protected readonly capitalizations = CAPITALIZATIONS;

  protected readonly outcome = signal<Outcome>('paid');
  protected readonly closedOn = signal('');
  protected readonly received = signal<number | null>(null);
  protected readonly newRate = signal<number | null>(null);
  protected readonly newMonths = signal<number | null>(null);
  protected readonly newCapitalization = signal<Capitalization>('end');
  /** The chosen transfer back; `0` is none. */
  protected readonly endTxId = signal(0);
  private readonly endChosen = signal(false);

  protected readonly outcomeText = computed(() =>
    tr(
      this.outcome() === 'paid'
        ? 'deposits.outcomePaidText'
        : this.outcome() === 'renewed'
          ? 'deposits.outcomeRenewedText'
          : 'deposits.outcomeBrokenText',
    ),
  );

  private readonly backRead = get<DepositTransfer[]>(() => {
    const d = this.d();
    const amount = this.received();
    if (!this.ending() || !d || this.outcome() === 'renewed' || !amount || amount <= 0 || !this.closedOn())
      return undefined;
    return {
      url: 'deposits/transfers',
      query: { amount, date: this.closedOn(), way: 'in', currency: d.currency },
    };
  });
  private readonly back = latest(this.backRead);
  protected readonly endOptions = computed<Option<number>[]>(() => {
    const found = this.back() ?? [];
    return [
      ...found.map((t) => ({ value: t.id, label: transferText(t), note: t.description })),
      { value: 0, label: tr('deposits.noTransfer') },
    ];
  });

  constructor() {
    // The closest matching transfer back is proposed until the person picks one.
    effect(() => {
      const first = this.back()?.[0]?.id ?? 0;
      if (!this.endChosen()) this.endTxId.set(first);
    });
  }

  protected capitalizationName = (c: Capitalization) => CAPITALIZATION_NAMES[c];
  protected transfer = (t: DepositTransfer) => transferText(t);
  protected statusOf = (d: Deposit) => statusText(d);

  protected line(d: Deposit): string {
    return [statusText(d), ownerText(d)].filter(Boolean).join(' · ');
  }

  protected startEnd(d: Deposit) {
    const outcome: Outcome = d.status === 'open' ? 'broken' : 'paid';
    this.newRate.set(d.full!.rate);
    this.newMonths.set(null);
    this.newCapitalization.set(d.full!.capitalization);
    this.end.reset();
    this.choose(d, outcome);
    this.ending.set(true);
  }

  protected choose(d: Deposit, outcome: Outcome) {
    const start = endDefaults(d, outcome, today());
    this.outcome.set(outcome);
    this.closedOn.set(start.closedOn);
    this.received.set(start.received);
    this.endChosen.set(false);
    this.endTxId.set(0);
  }

  protected pickEnd(id: number) {
    this.endChosen.set(true);
    this.endTxId.set(id);
  }

  protected async finish(d: Deposit) {
    const renewed = this.outcome() === 'renewed';
    const body = {
      outcome: this.outcome(),
      closedOn: this.closedOn(),
      received: this.received(),
      endTxId: renewed ? null : this.endTxId() || null,
      renewal: renewed
        ? { rate: this.newRate(), months: this.newMonths(), capitalization: this.newCapitalization() }
        : null,
    };
    let next: number | null = null;
    const ok = await this.end.run(async () => {
      next = (await this.api.post<{ id: number | null }>(`deposits/${d.id}/end`, body)).id;
    });
    if (!ok) return;
    this.ending.set(false);
    this.toast.success(tr('deposits.ended'));
    if (next !== null) await this.router.navigate(['/accounts/deposits', next]);
    else this.data.reload();
  }

  protected async reopen(d: Deposit) {
    if (!(await this.undo.run(() => this.api.delete(`deposits/${d.id}/end`)))) return;
    this.toast.success(tr('deposits.reopened'));
    this.data.reload();
  }

  protected async remove(d: Deposit) {
    if (!(await this.removal.run(() => this.api.delete(`deposits/${d.id}`)))) return;
    this.removing.set(false);
    await this.router.navigate(['/accounts']);
  }
}
