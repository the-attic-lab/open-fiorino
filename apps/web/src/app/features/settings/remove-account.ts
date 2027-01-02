import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, get } from '../../core/api';
import { Submit } from '../../core/submit';
import { Auth } from '../../core/auth';
import { Actions, Button, Field, Form, UiInput } from '../../ui';
import { TranslocoPipe } from '@jsverse/transloco';

interface Person {
  id: number;
  name: string;
  role: string;
  disabled: boolean;
  you: boolean;
}

/** Deletes the account with all its data. */
@Component({
  selector: 'app-remove-account',
  imports: [TranslocoPipe, Actions, Button, Field, Form, FormsModule, UiInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [uiForm]="form" (submitted)="remove()">
      <p>
        {{ 'settings.removeAccountWarning' | transloco: { email: auth.user()?.email } }}
      </p>
      @switch (leaving.value()?.after) {
        @case ('home') {
          <p data-testid="server-after">{{ 'admin.leavingHome' | transloco }}</p>
        }
        @case ('nobody') {
          <p data-testid="server-after">
            {{ 'admin.leavingNobody' | transloco }} <code>openfiorino admin &lt;e-mail&gt;</code>
          </p>
        }
      }
      @if (heirs().length) {
        <ui-field
          [label]="'settings.whoTakesOver' | transloco"
          [hint]="'settings.whoTakesOverHint' | transloco"
        >
          <select uiInput name="successor" required [(ngModel)]="successor">
            <option [ngValue]="null" disabled>{{ 'settings.pickPerson' | transloco }}</option>
            @for (p of heirs(); track p.id) {
              <option [ngValue]="p.id">{{ p.name }}</option>
            }
          </select>
        </ui-field>
      }
      <ui-actions
        ><button uiButton="danger" [busy]="form.busy()">{{ 'settings.removeForever' | transloco }}</button>
        <button uiButton="secondary" type="button" (click)="closed.emit()">
          {{ 'settings.keepAccount' | transloco }}
        </button>
      </ui-actions>
    </form>
  `,
})
export class RemoveAccount {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  protected readonly form = new Submit();
  /** The person changed their mind. */
  readonly closed = output();
  protected readonly successor = signal<number | null>(null);
  private readonly household = get<{ people: Person[] }>(() =>
    this.auth.user()?.role === 'owner' ? { url: 'household' } : undefined,
  );
  /** What becomes of the administration of the server, said before the account goes. */
  protected readonly leaving = get<{ after: 'others' | 'home' | 'nobody' }>(() =>
    this.auth.user()?.serverAdmin ? { url: 'admin/leaving' } : undefined,
  );
  /** An owner who is the only one with the role hands the household to someone with access. */
  protected readonly heirs = computed(() => {
    const people = this.household.value()?.people ?? [];
    if (people.some((p) => !p.you && !p.disabled && p.role === 'owner')) return [];
    return people.filter((p) => !p.you && !p.disabled);
  });

  protected async remove() {
    if (
      !(await this.form.run(() =>
        this.api.post('auth/delete', {
          successor: this.heirs().length ? (this.successor() ?? undefined) : undefined,
        }),
      ))
    )
      return;
    this.auth.forget();
  }
}
