import { computed, inject, Injectable, signal } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { Api } from './api';
import { Auth } from './auth';

/** How many things wait for whoever runs the server: the number by the entry of the administration in the menu. */
@Injectable({ providedIn: 'root' })
export class ServerAdmin {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly count = signal(0);
  /** The person runs the server: the mark, apart from the role in the home. */
  readonly on = computed(() => !!this.auth.user()?.serverAdmin);
  /** None for anyone without the mark, also right after signing out. */
  readonly waiting = computed(() => (this.on() ? this.count() : 0));
  private loadedAt = 0;

  /** Asks again unless it did a moment ago; `force` when the number may have changed. */
  async load(force = false): Promise<void> {
    if (!this.on() || (!force && Date.now() - this.loadedAt < 30_000)) return;
    this.loadedAt = Date.now();
    try {
      this.count.set((await this.api.get<{ waiting: number }>('admin')).waiting);
    } catch {
      this.loadedAt = 0;
    }
  }

  /** The page of the administration read the number with its data. */
  seen(waiting: number): void {
    this.count.set(waiting);
    this.loadedAt = Date.now();
  }
}

/** The page of the administration: anyone else lands on the settings of the app. */
export const runsServer: CanActivateFn = async () => {
  const router = inject(Router);
  return (await inject(Auth).check())?.serverAdmin ? true : router.createUrlTree(['/settings']);
};
