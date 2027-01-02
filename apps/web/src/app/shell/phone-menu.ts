import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Auth } from '../core/auth';
import { Features } from '../core/features';
import { tr } from '../core/i18n';
import { type DueReminder } from '../core/reminders';
import { ServerAdmin } from '../core/server-admin';
import { Dialog, Glass, Icon, type IconName, plural } from '../ui';
import {
  ADMIN,
  APP_SETTINGS,
  CREST,
  currentOf,
  HOUSEHOLD,
  type NavGroup,
  type NavItem,
  type Pillar,
} from './nav';
import { shownViews } from './path';
import { Phone } from './phone';
import { ScreenViews } from './screen-views';
import { WhoseMenu } from './whose';

const DASHBOARD = '/dashboard';

interface Place {
  /** Null for the dashboard. */
  pillar: Pillar | null;
  label: string;
  icon: IconName;
  on: boolean;
  due: DueReminder[];
}

/**
 * The menu of a phone: the dashboard and every pillar at the bottom, and a round button with the rest. A pillar
 * opens the screen left in it; tapped again, or by its name above the title, it lists its screens.
 */
@Component({
  selector: 'app-phone-menu',
  imports: [Dialog, Glass, Icon, RouterLink, TranslocoPipe, WhoseMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="dock" [attr.aria-label]="'shell.navigation' | transloco" [class.short]="short()">
      <div #bar class="bar" uiGlass="light" [style.--places]="places().length">
        @for (p of places(); track p.pillar) {
          <a
            [attr.href]="first(p)"
            [class.on]="p.on"
            [attr.data-pillar]="p.pillar"
            [attr.aria-current]="p.on ? 'true' : null"
            (click)="$event.preventDefault(); go(p)"
          >
            <ui-icon [name]="p.icon" [size]="22" /><span class="name">{{ p.label }}</span>
            @if (p.due.length) {
              <span class="dot" data-testid="bar-reminders"
                ><span aria-hidden="true">{{ p.due.length }}</span
                ><span class="visually-hidden">{{ remindersText(p.due.length) }}</span></span
              >
            }
          </a>
        }
      </div>
      <button
        type="button"
        class="rest"
        uiGlass="light"
        aria-haspopup="dialog"
        [attr.aria-label]="moreText()"
        (click)="phone.sheet.set('rest')"
      >
        <ui-icon name="menu" [size]="24" />
        @if (admin.waiting()) {
          <span class="dot waiting" aria-hidden="true">{{ admin.waiting() }}</span>
        }
      </button>
    </nav>

    <ui-dialog [heading]="heading()" [open]="!!phone.sheet()" (openChange)="$event || close()">
      @if (phone.sheet() === 'rest') {
        <app-whose />
        <div class="list">
          <button type="button" (click)="close(); search.emit()">
            <ui-icon name="search" />{{ 'shell.searchHeading' | transloco }}
          </button>
          @for (i of rest(); track i.path) {
            <a
              [routerLink]="i.path"
              [attr.aria-current]="i.path === current() ? 'page' : null"
              (click)="close()"
              ><ui-icon [name]="i.icon" />{{ i.label }}
              @if (i.server && admin.waiting()) {
                <span class="waiting" data-testid="admin-waiting"
                  ><span aria-hidden="true">{{ admin.waiting() }}</span
                  ><span class="visually-hidden">{{ waitingText() }}</span></span
                >
              }
            </a>
          }
          @if (features.uses(crest.method)) {
            <a
              [routerLink]="crest.path"
              [attr.aria-current]="url().startsWith(crest.path) ? 'page' : null"
              (click)="close()"
              ><ui-icon [name]="crest.icon" />{{ crest.label }}</a
            >
          }
          <a routerLink="/settings/account" (click)="close()"
            ><ui-icon name="users" />{{ 'shell.accountSettings' | transloco }}
            <span class="meta mail">{{ auth.user()?.email }}</span></a
          >
          <button type="button" (click)="close(); auth.logout()">
            <ui-icon name="logout" />{{ 'shell.signOut' | transloco }}
          </button>
        </div>
      } @else {
        @for (g of lists(); track g.pillar; let first = $first) {
          <section [attr.data-pillar]="g.pillar">
            @if (!first || phone.sheet() === 'pillars') {
              <h3>{{ g.heading }}</h3>
            }
            <div class="list" [class.tiles]="!first || phone.sheet() === 'pillars'">
              @for (i of g.items; track i.path) {
                <span class="entry">
                  <a
                    [routerLink]="i.path"
                    [attr.aria-current]="i.path === current() ? 'page' : null"
                    (click)="close()"
                    >{{ i.label }}</a
                  >
                  @if (due().get(i.path); as d) {
                    <button
                      type="button"
                      class="bell"
                      data-testid="sheet-reminders"
                      aria-haspopup="dialog"
                      [attr.aria-label]="showText(d.length)"
                      (click)="openFrom(d)"
                    >
                      <ui-icon name="bell" [size]="16" /><span aria-hidden="true">{{ d.length }}</span>
                    </button>
                  }
                </span>
                @for (v of !first || phone.sheet() === 'pillars' ? [] : nested(i); track v.label) {
                  <a
                    class="sub"
                    [routerLink]="v.path"
                    [queryParams]="v.params"
                    [attr.aria-current]="v.on ? 'page' : null"
                    (click)="close()"
                    >{{ v.label }}</a
                  >
                }
              }
            </div>
          </section>
        }
      }
    </ui-dialog>
  `,
  styleUrl: './phone-menu.css',
})
export class PhoneMenu {
  /** The menu without what is switched off. */
  readonly groups = input.required<NavGroup[]>();
  readonly url = input.required<string>();
  readonly pillar = input.required<Pillar | null>();
  /** Reminders not done yet by the address of their menu entry. */
  readonly due = input.required<Map<string, DueReminder[]>>();
  readonly search = output<void>();
  /** The reminders to show, and what gets the focus once their window closes. */
  readonly openDue = output<{ due: DueReminder[]; back: HTMLElement }>();

  protected readonly auth = inject(Auth);
  protected readonly phone = inject(Phone);
  protected readonly features = inject(Features);
  protected readonly crest = CREST;
  protected readonly admin = inject(ServerAdmin);
  protected readonly waitingText = computed(() =>
    tr('admin.waitingText', { count: plural(this.admin.waiting(), 'admin.thingCount') }),
  );
  /** The round button says what waits inside it. */
  protected readonly moreText = computed(() =>
    this.admin.waiting()
      ? tr('admin.moreWaiting', { count: plural(this.admin.waiting(), 'admin.thingCount') })
      : tr('shell.more'),
  );
  private readonly router = inject(Router);

  private readonly pillars = computed(() => this.groups().filter((g) => g.pillar));
  protected readonly places = computed<Place[]>(() => [
    this.place(null, this.groups()[0]!.items[0]!),
    ...this.pillars().map((g) => this.place(g.pillar!, { label: g.heading!, icon: g.icon! }, g.items)),
  ]);
  /** Everything of no pillar but the dashboard, which is in the bar, and what a computer has behind the person. */
  protected readonly rest = computed(() => [
    ...this.groups()
      .filter((g) => !g.pillar)
      .flatMap((g) => g.items)
      .filter((i) => i.path !== DASHBOARD),
    HOUSEHOLD,
    APP_SETTINGS,
    ...(this.admin.on() ? [ADMIN] : []),
  ]);
  private readonly live = inject(ScreenViews).views;
  /** Views of a screen under its entry, but the first, which is the entry itself. */
  protected nested(i: NavItem) {
    const live = this.live();
    const views = live?.[0]?.path === i.path ? live : i.live ? null : i.views;
    if (!views || views.length < 2) return [];
    const url = this.url();
    return shownViews(views, url, this.router.parseUrl(url).queryParams)
      .slice(1)
      .map((v) => ({ ...v, on: v.on && i.path === this.current() }));
  }
  /** The pillar asked for, then the others: any screen is two taps away from any other. */
  protected readonly lists = computed(() => {
    const asked = this.phone.sheet();
    return [...this.pillars()].sort((a, b) => Number(b.pillar === asked) - Number(a.pillar === asked));
  });
  protected readonly heading = computed(() => {
    const sheet = this.phone.sheet();
    if (sheet === 'rest') return this.auth.user()?.household ?? '';
    return this.pillars().find((g) => g.pillar === sheet)?.heading ?? this.places()[0]!.label;
  });
  protected readonly current = computed(() =>
    currentOf(
      this.url(),
      this.groups().flatMap((g) => g.items),
    ),
  );

  /** A name would be cut: only the open place keeps it, the others leave it to screen readers. */
  protected readonly short = signal(false);
  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');

  constructor() {
    const size = new ResizeObserver(() => this.fit());
    inject(DestroyRef).onDestroy(() => size.disconnect());
    afterNextRender(() => {
      size.observe(this.bar().nativeElement.parentElement!);
      void document.fonts?.ready.then(() => this.fit());
    });
    afterRenderEffect(() => {
      this.places();
      this.fit();
    });
  }

  private fit() {
    const dock = this.bar().nativeElement.parentElement!;
    dock.classList.remove('short');
    const cut = [...dock.querySelectorAll<HTMLElement>('.name')].some((n) => n.scrollWidth > n.clientWidth);
    dock.classList.toggle('short', cut);
    this.short.set(cut);
  }

  private place(pillar: Pillar | null, own: Pick<NavItem, 'label' | 'icon'>, items: NavItem[] = []): Place {
    const paths = pillar ? items.map((i) => i.path) : [DASHBOARD];
    return {
      pillar,
      label: own.label,
      icon: own.icon,
      on: pillar ? this.pillar() === pillar : this.url().startsWith(DASHBOARD),
      due: paths.flatMap((p) => this.due().get(p) ?? []),
    };
  }

  protected first(p: Place): string {
    const group = this.pillars().find((g) => g.pillar === p.pillar);
    return group ? group.items[0]!.path : DASHBOARD;
  }

  protected go(p: Place) {
    if (p.on) return this.phone.sheet.set(p.pillar ?? 'pillars');
    const group = this.pillars().find((g) => g.pillar === p.pillar);
    void this.router.navigateByUrl(group ? this.phone.open(group) : DASHBOARD);
  }

  protected close() {
    this.phone.sheet.set(null);
  }

  /** The sheet closes, so the focus comes back to the place in the bar. */
  protected openFrom(due: DueReminder[]) {
    const bar = this.bar().nativeElement;
    const back = bar.querySelector<HTMLElement>('a.on') ?? bar.querySelector<HTMLElement>('a')!;
    this.close();
    this.openDue.emit({ due, back });
  }

  protected showText(n: number) {
    return tr('shell.showReminders', { count: this.remindersText(n) });
  }

  protected remindersText(n: number) {
    return plural(n, 'shell.reminderCount');
  }
}
