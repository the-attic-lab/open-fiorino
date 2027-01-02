import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Auth } from '../core/auth';
import { Features } from '../core/features';
import { tr } from '../core/i18n';
import { ServerAdmin } from '../core/server-admin';
import { Avatar, Icon, plural } from '../ui';
import { PERSON } from './nav';

/** The signed-in person at the bottom of the left menu: behind the name the account, the household, the badges, the settings and signing out. */
@Component({
  selector: 'app-person-menu',
  imports: [Avatar, Icon, RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      #opener
      type="button"
      class="me"
      aria-haspopup="true"
      [class.on]="mine()"
      [attr.aria-expanded]="open()"
      [title]="auth.user()?.name ?? ''"
      (click)="toggle()"
    >
      <ui-avatar [name]="auth.user()?.name ?? ''" [tone]="tone()" [size]="32" />
      @if (waiting()) {
        <em class="hint"
          ><span aria-hidden="true">{{ waiting() }}</span
          ><span class="visually-hidden">{{ waitingText() }}</span></em
        >
      }
      <span
        >{{ auth.user()?.name }}<small>{{ 'shell.personMenu' | transloco }}</small></span
      >
      <ui-icon name="chevron" [size]="15" />
    </button>
    <div #menu popover="auto" (toggle)="open.set(menu.matches(':popover-open'))" (click)="close()">
      @for (i of entries(); track i.path) {
        <a [routerLink]="i.path" [attr.aria-current]="i.path === current() ? 'page' : null"
          ><ui-icon [name]="i.icon" />{{ i.label }}
          @if (i.server && waiting()) {
            <em class="count" data-testid="admin-waiting"
              ><span aria-hidden="true">{{ waiting() }}</span
              ><span class="visually-hidden">{{ waitingText() }}</span></em
            >
          }
        </a>
      }
      <button type="button" (click)="auth.logout()">
        <ui-icon name="logout" />{{ 'shell.signOut' | transloco }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .me {
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-height: 46px;
      padding: 4px 7px;
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      color: var(--text);
      font-weight: 500;
      line-height: 1.2;
      text-align: left;
    }
    /* What waits for whoever runs the server shows with the menu closed too. */
    .hint {
      position: absolute;
      top: 0;
      left: 29px;
      min-width: 17px;
      padding: 0 4px;
      border: 2px solid var(--menu);
      border-radius: var(--round);
      background: var(--action);
      color: #fff;
      font-size: var(--type-xs);
      font-style: normal;
      font-weight: 500;
      line-height: 13px;
      text-align: center;
    }
    .count {
      min-width: 22px;
      margin-left: auto;
      padding: 0 6px;
      border-radius: var(--round);
      background: var(--action);
      color: #fff;
      font-size: var(--type-s);
      font-style: normal;
      font-weight: 500;
      line-height: 20px;
      text-align: center;
    }
    .me:hover,
    .me.on {
      background: var(--menu-hover);
    }
    .me > span {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    small {
      display: block;
      overflow: hidden;
      color: var(--text-2);
      font-size: var(--type-xs);
      font-weight: 400;
      text-overflow: ellipsis;
    }
    .me > ui-icon {
      color: var(--text-2);
      transform: rotate(180deg);
    }
    .me:focus-visible {
      outline-offset: -2px;
    }
    /* Icons only: the face alone, its words still there for a screen reader. */
    :host(.narrow) .me > :is(span, ui-icon) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    [popover] {
      position: fixed;
      inset: auto;
      width: 224px;
      margin: 0;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--card);
      box-shadow: 0 8px 24px rgb(6 27 49 / 0.14);
      color: var(--text);
    }
    [popover] :is(a, button) {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-height: 36px;
      padding: 0 10px;
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      color: inherit;
      font-size: var(--type-m);
      text-align: left;
      text-decoration: none;
    }
    [popover] :is(a, button):hover,
    [popover] [aria-current='page'] {
      background: var(--sunk);
    }
    [popover] ui-icon {
      color: var(--text-2);
    }
    @media (pointer: coarse) {
      [popover] :is(a, button) {
        min-height: 44px;
      }
    }
  `,
})
export class PersonMenu {
  protected readonly auth = inject(Auth);
  private readonly features = inject(Features);
  readonly tone = input(0);
  /** The address of the open screen when it is one of these entries. */
  readonly current = input<string | null>(null);
  protected readonly open = signal(false);
  private readonly admin = inject(ServerAdmin);
  /** Every entry this person may open: the badges only with them on, the administration only to whoever runs the server. */
  protected readonly entries = computed(() =>
    PERSON.filter(
      (i) =>
        this.features.uses(i.method) && (!i.adults || this.auth.adult()) && (!i.server || this.admin.on()),
    ),
  );
  /** Things that wait for whoever runs the server. */
  protected readonly waiting = this.admin.waiting;
  protected readonly waitingText = computed(() =>
    tr('admin.waitingText', { count: plural(this.waiting(), 'admin.thingCount') }),
  );
  /** One of its screens is open. */
  protected readonly mine = computed(() => this.entries().some((i) => i.path === this.current()));
  private readonly opener = viewChild.required<ElementRef<HTMLElement>>('opener');
  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');

  protected toggle() {
    const menu = this.menu().nativeElement;
    menu.togglePopover();
    if (!menu.matches(':popover-open')) return;
    const at = this.opener().nativeElement.getBoundingClientRect();
    menu.style.bottom = `${document.documentElement.clientHeight - at.top + 6}px`;
    menu.style.left = `${at.left}px`;
    menu.querySelector('a')?.focus();
  }

  protected close() {
    this.menu().nativeElement.hidePopover();
  }
}
