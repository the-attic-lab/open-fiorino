import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../core/api';
import { Failure } from '../../core/failure';
import { Submit } from '../../core/submit';
import {
  Actions,
  Button,
  Card,
  DayPipe,
  Empty,
  Field,
  FilterBar,
  Form,
  Notice,
  Pagination,
  Pill,
  plural,
  day,
  Skeleton,
  SortHead,
  Table,
  UiInput,
} from '../../ui';
import { type Message, messagesSource, type Status } from './mail-messages.source';
import type { Mailbox } from './mail-box';
import { TranslocoPipe } from '@jsverse/transloco';
import { tr } from '../../core/i18n';

const STATUSES: Record<Status, { label: string; kind: 'neutral' | 'ok' | 'warn' | 'err' }> = {
  imported: { label: tr('import.statusImported'), kind: 'ok' },
  duplicate: { label: tr('import.statusDuplicate'), kind: 'neutral' },
  password: { label: tr('import.statusPassword'), kind: 'warn' },
  unrecognized: { label: tr('import.statusUnknown'), kind: 'warn' },
  skipped: { label: tr('import.statusSkipped'), kind: 'neutral' },
  rejected: { label: tr('import.statusRejected'), kind: 'err' },
  failed: { label: tr('import.statusFailed'), kind: 'err' },
};

/** Mails read from the folder, with what became of each; "Check now" reads new ones. */
@Component({
  selector: 'app-mail-messages',
  imports: [
    Failure,
    SortHead,
    TranslocoPipe,
    Actions,
    Button,
    Card,
    DayPipe,
    Empty,
    Field,
    FilterBar,
    Form,
    FormsModule,
    Notice,
    Pagination,
    Pill,
    Skeleton,
    Table,
    UiInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-card [heading]="'import.importMailbox' | transloco" [lead]="checked()">
      <form class="inline" [uiForm]="form" (submitted)="check()">
        <ui-actions
          ><button uiButton [busy]="form.busy()">{{ 'import.checkNow' | transloco }}</button></ui-actions
        >
      </form>
      @if (mailbox().lastError; as e) {
        <ui-notice kind="warning">{{ 'import.lastCheckFailed' | transloco: { e: e } }}</ui-notice>
      }
      @if (!source.blank()) {
        <ui-filter-bar
          [label]="'import.searchMail' | transloco"
          [(text)]="source.text"
          [(open)]="advanced"
          [active]="source.active()"
          (cleared)="source.clear()"
        >
          <ui-field [label]="'import.status' | transloco">
            <select
              uiInput
              [ngModel]="source.filters().status"
              (ngModelChange)="source.set({ status: $event })"
            >
              <option value="">{{ 'common.all' | transloco }}</option>
              @for (s of statuses; track s[0]) {
                <option [value]="s[0]">{{ s[1].label }}</option>
              }
            </select>
          </ui-field>
        </ui-filter-bar>
      }
      @if (source.error()) {
        <app-failure small [of]="source" />
      }
      @if (source.total() !== undefined) {
        @if (source.total(); as total) {
          <ui-table class="compact">
            <table>
              <thead>
                <tr>
                  <th scope="col" [uiSort]="source.sort" key="sender">{{ 'import.mail' | transloco }}</th>
                  <th scope="col" [uiSort]="source.sort" key="received" down>
                    {{ 'import.sentAt' | transloco }}
                  </th>
                  <th scope="col">{{ 'import.attachments' | transloco }}</th>
                  <th scope="col" [uiSort]="source.sort" key="status">{{ 'import.status' | transloco }}</th>
                </tr>
              </thead>
              <tbody>
                @for (m of source.rows(); track m.id) {
                  <tr>
                    <th scope="row" class="lead">
                      {{ m.sender }}
                      <span class="sub">{{ m.subject || ('import.noSubject' | transloco) }}</span>
                      @if (m.reason) {
                        <span class="sub">{{ m.reason }}</span>
                      }
                      <span class="sub phone-only">{{ m.sentAt | day }}</span>
                    </th>
                    <td [attr.data-label]="'import.sentAt' | transloco" class="nowrap">
                      {{ m.sentAt | day }}
                    </td>
                    <td [attr.data-label]="'import.attachments' | transloco" class="files">{{ files(m) }}</td>
                    <td class="key">
                      <ui-pill [kind]="status(m.status).kind">{{ status(m.status).label }}</ui-pill>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </ui-table>
          <ui-pagination [(page)]="source.page" [total]="total" [pageSize]="source.pageSize" />
        } @else if (source.blank()) {
          <ui-empty
            small
            scene="emptyMailbox"
            [heading]="'import.nothingYet' | transloco"
            [text]="'import.pressCheck' | transloco"
          />
        } @else {
          <ui-empty small scene="search" [heading]="'common.noMatch' | transloco">
            <button uiButton="secondary" type="button" (click)="source.clear()">
              {{ 'common.clearFilters' | transloco }}
            </button>
          </ui-empty>
        }
      } @else if (source.loading()) {
        <ui-skeleton />
      }
    </ui-card>
  `,
  styles: `
    .files {
      overflow-wrap: anywhere;
    }
  `,
})
export class MailMessages {
  private readonly api = inject(Api);
  readonly mailbox = input.required<Mailbox>();
  /** After "Check now", also a failed one; true when some mail added operations. */
  readonly checkedNow = output<boolean>();
  protected readonly statuses = Object.entries(STATUSES);
  protected readonly form = new Submit();
  protected readonly source = messagesSource();
  protected readonly advanced = signal(false);
  protected readonly checked = computed(() => {
    const at = this.mailbox().checkedAt;
    return at ? tr('import.checkedAt', { at: day(at) }) : tr('import.neverChecked');
  });

  protected status = (s: Status) => STATUSES[s] ?? { label: s, kind: 'neutral' as const };
  protected files = (m: Message) => m.attachments.map((a) => a.name).join(', ') || '–';

  protected async check() {
    let result = { fetched: 0, imported: 0 };
    const ok = await this.form.run(async () => {
      result = await this.api.post<{ fetched: number; imported: number }>('mail/check');
    });
    this.source.reload();
    this.checkedNow.emit(ok && result.imported > 0);
    if (!ok) return;
    const { fetched, imported } = result;
    this.form.success.set(
      !fetched
        ? imported
          ? tr('import.importedAfterPassword', { count: plural(imported, 'import.mailCountGenitive') })
          : tr('import.noNewMail')
        : tr('import.newMail', {
            fetched,
            word: imported
              ? tr('import.importedFrom', { count: plural(imported, 'import.mailCountGenitive') })
              : tr('import.nothingImported'),
          }),
    );
  }
}
