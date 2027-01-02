import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { get, latest } from '../../core/api';
import { Auth } from '../../core/auth';
import { urlState } from '../../core/url-state';
import { Toast } from '../../ui';
import type { BillView, Overview } from './model';

/** What the screens of the section share: the overview, the toast after a change and the open windows. */
@Injectable()
export class BillsStore {
  /** A payment opened by its address, as from the calendar or the dashboard. */
  private readonly linked = urlState({ bill: '' });
  constructor() {
    effect(() => {
      const bill = this.data()?.bills.find((b) => String(b.id) === this.linked().bill);
      if (bill) untracked(() => this.open(bill));
    });
    effect(() => {
      if (!this.details()) untracked(() => this.data() && this.linked.set({ bill: '' }));
    });
  }
  readonly canWrite = inject(Auth).canWrite;
  readonly overview = get<Overview>(() => ({ url: 'bills' }));
  readonly data = latest(this.overview);
  readonly empty = computed(() => {
    const d = this.data();
    return !!d && !d.bills.length && !d.proposals.length && !d.events.length;
  });
  private readonly toast = inject(Toast);
  readonly adding = signal(false);
  /** The payment the form changes; null for a new one. */
  readonly editing = signal<number | null>(null);
  readonly details = signal(false);
  readonly chosen = signal<BillView | null>(null);

  edit(id: number | null) {
    this.details.set(false);
    this.editing.set(id);
    this.adding.set(true);
  }
  open(b: BillView) {
    this.chosen.set(b);
    this.details.set(true);
  }
  refresh(message: string) {
    if (message) this.toast.success(message);
    this.overview.reload();
  }
}
