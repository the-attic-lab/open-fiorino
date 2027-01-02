import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Api } from './api';
import { Features } from './features';
import { firstAnswer, type LanguageChoice, otherLanguage } from './i18n';
import { Passkeys } from './passkeys';
import { remembered } from './remembered';
import { Reminders } from './reminders';

/** `owner` is the administrator of the home. */
export type Role = 'owner' | 'importer' | 'viewer' | 'child';

/** Roles that upload files, download data and decide on the privacy of what is theirs, as on the server. */
export const IMPORTERS: readonly Role[] = ['owner', 'importer'];

export interface User {
  id: number;
  email: string;
  name: string;
  household: string;
  twoFactor: boolean;
  role: Role;
  language: LanguageChoice;
  /** Runs the server: the page of the administration, with no right in any home. */
  serverAdmin: boolean;
  /** "Whose money" picked on this device: a person's id, `shared`, or null for the whole household. */
  whose?: number | 'shared' | null;
}

/** The ways into the app for somebody who cannot sign in yet, as on the server. */
export type Door =
  | { kind: 'register'; email: string; name: string }
  | { kind: 'join'; token: string; name: string }
  | { kind: 'access'; token: string; code?: string; remove?: number[] };

/** The same before the person says who they are. */
export type Entrance =
  { kind: 'register' } | { kind: 'join'; token: string } | Extract<Door, { kind: 'access' }>;

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly passkeys = inject(Passkeys);
  private readonly features = inject(Features);
  private readonly reminders = inject(Reminders);
  readonly user = signal<User | null>(null);
  /** Whether the person may add and change household data; screens hide every write action otherwise. */
  readonly canWrite = computed(() => this.user()?.role === 'owner');
  /** Whether the person may upload files and download data. */
  readonly canImport = computed(() => IMPORTERS.includes(this.user()?.role ?? 'viewer'));
  /** Children see neither the visibility table nor other adults' settings. */
  readonly adult = computed(() => (this.user()?.role ?? 'child') !== 'child');
  private checked?: Promise<User | null>;

  /** The signed-in user; asks the server once per page load. */
  check(): Promise<User | null> {
    const ask = () => this.api.get<User>('auth/me').catch(() => null);
    // The answer from before the start is reused only when it found someone; a session may begin since.
    this.checked ??= (firstAnswer<User>() ?? Promise.resolve(null))
      .then((u) => u ?? ask())
      .then((u) => (u && this.is(u), u));
    return this.checked;
  }

  /** False when the password was right and the server waits for the code from the app. */
  async signIn(data: { email: string; password: string; code?: string }): Promise<boolean> {
    const user = await this.api.post<User | { twoFactor: true }>('auth/login', data);
    if (!('id' in user)) return false;
    this.entered(user);
    return true;
  }

  /** The person proved to have a passkey; no e-mail and no code are asked for. */
  async withPasskey() {
    this.entered(await this.passkeys.use<User>('auth/passkeys/sign-in'));
  }

  /** The code of two-step sign-in after a trip to the provider; gives the page the person was going to. */
  async withCode(code: string): Promise<string> {
    const { user, next } = await this.api.post<{ user: User; next: string }>('auth/oidc/code', { code });
    this.entered(user);
    return next;
  }

  /** Somebody who could not sign in before; without a password their device makes a passkey. */
  async comeIn(door: Door, password?: string) {
    const { kind, ...rest } = door;
    this.entered(
      password === undefined
        ? await this.passkeys.make<User>('auth/passkeys/new', { door })
        : await this.api.post<User>(`auth/${kind}`, { ...rest, password }),
    );
  }

  /** The person is back from the provider and accepted the form filled in with what it said. */
  async acceptNewcomer(who: { name: string; email?: string }) {
    this.entered(await this.api.post<User>('auth/oidc/new', who));
  }

  private entered(user: User) {
    this.checked = Promise.resolve(user);
    this.is(user);
  }

  async logout() {
    await this.api.post('auth/logout');
    this.forget();
  }

  private is(user: User) {
    this.user.set(user);
    this.features.user.set(user.id);
  }

  forget() {
    remembered.forget();
    this.checked = Promise.resolve(null);
    this.user.set(null);
    this.features.forget();
    this.reminders.forget();
    // Before signing in the browser decides the language; texts change only with a new page.
    if (otherLanguage()) location.assign('/sign-in');
    else void this.router.navigate(['/sign-in']);
  }
}

export const signedIn: CanActivateFn = async (_, state) => {
  const router = inject(Router);
  const auth = inject(Auth);
  const user = await auth.check();
  if (user && otherLanguage(user.language)) {
    // The texts of the person's language load only with a new page; nothing shows before it.
    location.assign(state.url);
    return new Promise<boolean>(() => undefined);
  }
  if (user) return true;
  // The dashboard is where signing in leads anyway, so its address says nothing new.
  const home = ['/', '/dashboard'].includes(state.url);
  return router.createUrlTree(['/sign-in'], { queryParams: home ? {} : { next: state.url } });
};

/** A session that ended elsewhere sends the user back to the login view. */
export const sessionInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  return next(req).pipe(
    catchError((e: unknown) => {
      if (
        e instanceof HttpErrorResponse &&
        e.status === 401 &&
        !req.url.startsWith('/api/auth/') &&
        auth.user()
      ) {
        auth.forget();
      }
      return throwError(() => e);
    }),
  );
};
