import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Failure } from '../../core/failure';
import { Auth } from '../../core/auth';
import { get } from '../../core/api';
import { BILL_VIEWS } from '../../shell/nav';
import { Button, Card, Empty, Skeleton } from '../../ui';
import { BillDialog } from './bill-dialog';
import { BillForm } from './bill-form';
import { BillsStore } from './store';
import { TranslocoPipe } from '@jsverse/transloco';
import { Header } from '../../shell/header';
import { HeaderAction } from '../../shell/header-action';

/** Frame of the bills: title, tabs, the toast after a change and the windows any screen may open. */
@Component({
  selector: 'app-bills-section',
  imports: [
    Failure,
    Header,
    HeaderAction,
    TranslocoPipe,
    BillDialog,
    BillForm,
    Button,
    Card,
    Empty,
    RouterLink,
    RouterOutlet,
    Skeleton,
  ],
  providers: [BillsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      <app-header [heading]="'bills.heading' | transloco" [views]="views">
        @if (store.canWrite()) {
          <button
            appMain
            icon="plus"
            [label]="'bills.addBill' | transloco"
            type="button"
            (click)="store.edit(null)"
          ></button>
        }
      </app-header>

      @if (store.overview.error()) {
        <app-failure [of]="store.overview" />
      }
      @if (store.data()) {
        @if (store.empty()) {
          <ui-card>
            <ui-empty
              scene="payments"
              [heading]="'bills.none' | transloco"
              [text]="canImport() ? ('bills.noneText' | transloco) : ''"
            >
              @if (canImport()) {
                <a uiButton="secondary" routerLink="/import" [queryParams]="{ from: 'bank' }">{{
                  'common.uploadStatement' | transloco
                }}</a>
              }
              @if (store.canWrite()) {
                <button uiButton type="button" (click)="store.edit(null)">
                  {{ 'bills.addBill' | transloco }}
                </button>
              }
            </ui-empty>
          </ui-card>
        } @else {
          <router-outlet />
        }
      } @else if (!store.overview.error()) {
        <ui-card><ui-skeleton [block]="320" /></ui-card>
      }
    </div>

    @if (store.canWrite()) {
      <app-bill-form
        [(open)]="store.adding"
        [accounts]="fullAccounts()"
        [billId]="store.editing()"
        (saved)="store.refresh($event)"
      />
    }
    <app-bill-dialog
      [(open)]="store.details"
      [bill]="store.chosen()"
      [canChange]="store.canWrite()"
      (edit)="store.edit($event.id)"
    />
  `,
  styles: `
    router-outlet {
      position: absolute;
    }
  `,
})
export class BillsSection {
  protected readonly store = inject(BillsStore);
  protected readonly canImport = inject(Auth).canImport;
  protected readonly views = BILL_VIEWS;
  private readonly accounts = get<{ id: number; name: string; level: string }[]>(() => ({
    url: 'bank/accounts',
  }));
  protected readonly fullAccounts = computed(() =>
    (this.accounts.value() ?? []).filter((a) => a.level === 'full'),
  );
}
