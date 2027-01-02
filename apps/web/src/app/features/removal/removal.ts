import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api, errorText, get } from '../../core/api';
import { tr } from '../../core/i18n';
import { Submit } from '../../core/submit';
import { Actions, Button, Dialog, Form, Toast } from '../../ui';
import { type Counts, type RemovableKind, removalTexts } from './model';

export interface Thing {
  kind: RemovableKind;
  id: number;
  name: string;
}

const URLS: Record<RemovableKind, string> = {
  loan: 'loans',
  bank: 'bank/accounts',
  broker: 'investments/accounts',
};

/** What was removed last, so its list can offer to bring it back. */
@Injectable({ providedIn: 'root' })
export class LastRemoved {
  readonly thing = signal<Thing | null>(null);
}

/** Asks before a loan or an account is removed: what goes with it, what changes and what stays. */
@Component({
  selector: 'app-remove-dialog',
  imports: [TranslocoPipe, Actions, Button, Dialog, Form],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog [heading]="'removal.question' | transloco: { name: thing().name }" [(open)]="open">
      <form [uiForm]="form" (submitted)="remove()">
        <ul data-testid="removal">
          @for (t of texts(); track t) {
            <li>{{ t }}</li>
          }
        </ul>
        <p class="meta">{{ 'removal.canUndo' | transloco }}</p>
        <ui-actions>
          <button uiButton="danger" [busy]="form.busy()">{{ action() }}</button>
          <button uiButton="link" type="button" (click)="open.set(false)">
            {{ 'common.cancel' | transloco }}
          </button>
        </ui-actions>
      </form>
    </ui-dialog>
  `,
  styles: `
    ul {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0 0 12px;
      padding-left: 20px;
    }
  `,
})
export class RemoveDialog {
  private readonly api = inject(Api);
  private readonly last = inject(LastRemoved);
  protected readonly form = new Submit();
  readonly thing = input.required<Thing>();
  readonly open = model(false);
  readonly removed = output();

  private readonly counts = get<Counts>(() =>
    this.open() ? { url: `${URLS[this.thing().kind]}/${this.thing().id}/removal` } : undefined,
  );
  protected readonly texts = computed(() =>
    removalTexts(this.thing().kind, this.counts.hasValue() ? this.counts.value() : undefined),
  );
  protected readonly action = computed(() =>
    this.thing().kind === 'loan' ? tr('loans.removeLoan') : tr('removal.removeAccount'),
  );

  protected async remove() {
    const thing = this.thing();
    if (!(await this.form.run(() => this.api.delete(`${URLS[thing.kind]}/${thing.id}`)))) return;
    this.last.thing.set(thing);
    this.open.set(false);
    this.removed.emit();
  }
}

/** Says in a toast what was removed from this list and brings it back; the offer ends when the list is left. */
@Component({
  selector: 'app-removed-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class RemovedNotice {
  private readonly api = inject(Api);
  private readonly toast = inject(Toast);
  private readonly last = inject(LastRemoved);
  readonly kind = input.required<RemovableKind>();
  readonly restored = output();

  constructor() {
    let open: ReturnType<Toast['show']> | undefined;
    effect(() => {
      const t = this.last.thing();
      if (t?.kind !== this.kind()) return;
      untracked(() => {
        this.last.thing.set(null);
        open = this.toast.show('success', tr('removal.removed', { name: t.name }), {
          label: tr('common.undo'),
          onAction: () => void this.restore(t),
        });
      });
    });
    inject(DestroyRef).onDestroy(() => open?.dismiss());
  }

  private async restore(t: Thing) {
    try {
      await this.api.post(`${URLS[t.kind]}/${t.id}/restore`);
      this.restored.emit();
    } catch (e) {
      this.toast.error(errorText(e));
    }
  }
}
