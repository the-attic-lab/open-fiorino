import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, type Params, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map, tap } from 'rxjs';
import { errorText } from '../core/api';
import { Auth } from '../core/auth';
import { focusOn } from '../core/focus';
import { feature, Features, type FeatureId } from '../core/features';
import { type DueReminder, Reminders } from '../core/reminders';
import { ServerAdmin } from '../core/server-admin';
import { Settled } from '../core/settled';
import { tr } from '../core/i18n';
import { Announcer, Button, Icon, Notice, plural, Logo, Skeleton } from '../ui';
import {
  ACCOUNT,
  ADMIN,
  APP_SETTINGS,
  ASIDE,
  CREST,
  currentOf,
  featuresOf,
  HOUSEHOLD,
  NAV,
  type NavGroup,
  type NavItem,
  PERSON,
  pillarOf,
} from './nav';
import { keptFrom, screenOf, shownViews } from './path';
import { ScreenViews } from './screen-views';
import { MENU_STATES, SideMenu } from './side-menu';
import { Phone } from './phone';
import { ShellNotices } from './notices';
import { PersonMenu } from './person-menu';
import { PhoneMenu } from './phone-menu';
import { RemindersWindow } from '../features/dashboard/reminders-window';
import { VersionLine } from './version-line';
import { WhoseMenu } from './whose';
import { Search } from './search';
import { TranslocoPipe } from '@jsverse/transloco';

const pathOf = (url: string) => url.split(/[?#]/)[0]!;

@Component({
  selector: 'app-shell',
  imports: [
    Logo,
    NgTemplateOutlet,
    TranslocoPipe,
    RouterOutlet,
    RouterLink,
    Icon,
    Button,
    Notice,
    PersonMenu,
    PhoneMenu,
    RemindersWindow,
    WhoseMenu,
    Search,
    Skeleton,
    VersionLine,
  ],
  host: {
    '(document:keydown)': 'shortcut($event)',
    '[attr.data-pillar]': 'pillar()',
    '[attr.data-menu]': 'side.state()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="skip" href="#content" (click)="$event.preventDefault(); main.focus()">{{
      'shell.skipToContent' | transloco
    }}</a>
    <header class="corner">
      <button
        type="button"
        class="size"
        aria-controls="menu"
        [attr.aria-label]="look().next | transloco"
        [title]="look().next | transloco"
        (click)="side.next()"
      >
        <ui-icon [name]="look().icon" [size]="22" />
      </button>
      <a class="brand" routerLink="/"><ui-logo ink="white" /></a>
    </header>
    <nav
      id="menu"
      class="side"
      [attr.aria-label]="'shell.mainNavigation' | transloco"
      (pointerover)="point($event)"
      (focusin)="point($event)"
      (pointerleave)="tip.set(null)"
      (focusout)="tip.set(null)"
    >
      <app-whose [narrow]="side.state() === 'icons'" />
      <div class="groups">
        @for (g of nav(); track g.items[0].path) {
          @if (g.pillar) {
            @let open = g.pillar === unfolded();
            <section class="pillar" [class.open]="open" [attr.data-pillar]="g.pillar">
              @let due = open ? [] : dueOf(g);
              <div class="line">
                <a
                  class="head"
                  [class.counted]="due.length"
                  [attr.href]="phone.open(g)"
                  [attr.aria-expanded]="open"
                  (click)="goTo(g, $event)"
                >
                  <ui-icon [name]="g.icon!" /><span>{{ g.heading }}</span>
                  @if (!open) {
                    <ui-icon class="fold" name="chevron" [size]="15" />
                  }
                </a>
                @if (due.length) {
                  <ng-container *ngTemplateOutlet="count; context: { $implicit: due }" />
                }
              </div>
              @if (open) {
                @for (i of g.items; track i.path) {
                  <ng-container *ngTemplateOutlet="entry; context: { $implicit: i }" />
                }
              }
            </section>
          } @else {
            <div class="plain">
              @for (i of g.items; track i.path) {
                <ng-container *ngTemplateOutlet="entry; context: { $implicit: i }" />
              }
            </div>
          }
        }
      </div>
      <app-person-menu
        class="foot"
        [class.narrow]="side.state() === 'icons'"
        [tone]="tone()"
        [current]="current()"
      />
    </nav>
    <ng-template #entry let-i>
      @let tree = trees().get(i.path);
      @let due = dueIn().get(i.path) ?? [];
      <div class="line">
        <a
          [routerLink]="i.path"
          [queryParams]="picksFor(i)"
          [class.on]="i.path === current() && !tree?.on"
          [class.up]="!!tree?.on"
          [class.counted]="due.length"
          [attr.aria-current]="i.path === current() && !tree?.on ? 'page' : null"
        >
          <ui-icon [name]="i.icon" /><span>{{ i.label }}</span>
        </a>
        @if (due.length) {
          <ng-container *ngTemplateOutlet="count; context: { $implicit: due }" />
        }
      </div>
      @if (tree) {
        <ul class="tree" [attr.aria-label]="'shell.viewsOf' | transloco: { screen: i.label }">
          @for (v of tree.views; track v.label) {
            <li>
              <a
                [routerLink]="v.path"
                [queryParams]="v.params"
                [class.on]="v.on"
                [attr.aria-current]="v.on ? 'page' : null"
                ><b></b><u></u><span>{{ v.label }}</span></a
              >
            </li>
          }
        </ul>
      }
    </ng-template>
    <ng-template #count let-due>
      <button
        type="button"
        class="count"
        data-testid="menu-reminders"
        aria-haspopup="dialog"
        [attr.aria-label]="showText(due.length)"
        (click)="openDue(due, $event)"
      >
        <em aria-hidden="true">{{ due.length }}</em>
      </button>
    </ng-template>
    @if (tip(); as t) {
      <span class="tip" aria-hidden="true" [style.top.px]="t.top" [style.left.px]="t.left">{{ t.text }}</span>
    }
    <main #main id="content" tabindex="-1" [attr.data-pillar]="pillar()">
      <div class="page" [class.waiting]="!settled.ready()">
        @if (!settled.ready()) {
          <ui-skeleton class="wait" [lines]="4" [block]="220" />
        }
        <router-outlet />
        <app-version-line />
      </div>
    </main>
    <ng-template #notices>
      @if (offHere(); as f) {
        <ui-notice class="switch" data-testid="feature-off">
          <p>
            {{
              'shell.featureOff'
                | transloco
                  : {
                      word: f.kind === 'pillar' ? ('shell.pillar' | transloco) : ('shell.addon' | transloco),
                      label: f.label,
                    }
            }}
          </p>
          <button uiButton="secondary" [small]="true" type="button" (click)="turnOn(f.id)">
            {{ 'shell.turnOnFeature' | transloco: { label: f.label } }}
          </button>
        </ui-notice>
      }
      @if (methodOffHere(); as m) {
        <ui-notice class="switch" data-testid="method-off">
          <p>{{ (m === 'bills' ? 'shell.billsOff' : 'shell.budgetOff') | transloco }}</p>
          @if (auth.canWrite()) {
            <button uiButton="secondary" [small]="true" type="button" (click)="turnOnMethod(m)">
              {{ (m === 'bills' ? 'shell.turnOnBills' : 'shell.turnOnEnvelopes') | transloco }}
            </button>
          }
        </ui-notice>
      }
      @for (f of proposals(); track f.id) {
        <ui-notice class="switch" kind="warning" data-testid="feature-proposal">
          <p>
            {{
              'shell.dataForFeatureOff'
                | transloco
                  : {
                      word:
                        f.kind === 'pillar'
                          ? ('shell.pillarGenitive' | transloco)
                          : ('shell.addonGenitive' | transloco),
                      label: f.label,
                    }
            }}
          </p>
          <span class="row">
            <button uiButton [small]="true" type="button" (click)="turnOn(f.id)">
              {{ 'shell.turnOnFeature' | transloco: { label: f.label } }}
            </button>
            <button uiButton="link" [small]="true" type="button" (click)="notNow(f.id)">
              {{ 'shell.notNow' | transloco }}
            </button>
          </span>
        </ui-notice>
      }
      @if (switchError()) {
        <ui-notice kind="error" class="switch">{{ switchError() }}</ui-notice>
      }
    </ng-template>
    <app-phone-menu
      [groups]="nav()"
      [url]="url()"
      [pillar]="pillar()"
      [due]="dueIn()"
      (search)="searching.set(true)"
      (openDue)="openDue($event.due, $event.back)"
    />
    <app-reminders-window [due]="windowDue()" [open]="windowOpen()" (openChange)="$event || closeDue()" />
    <app-search [(open)]="searching" [screens]="screens()" />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: var(--side) minmax(0, 1fr);
      min-height: 100dvh;
    }
    .skip {
      position: absolute;
      left: -999px;
    }
    .skip:focus {
      top: 8px;
      left: 8px;
      z-index: 10;
      padding: 8px 12px;
      background: var(--card);
    }
    /* The icon of the state over the icons of the menu, then the logo: on the band, at one place in every state. */
    .corner {
      position: fixed;
      z-index: 6;
      top: 0;
      left: 0;
      display: flex;
      align-items: center;
      width: var(--corner);
      height: var(--band);
    }
    .size {
      display: grid;
      flex: none;
      place-items: center;
      width: 40px;
      height: 40px;
      margin-left: 15px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      color: var(--on-neon);
    }
    .size:hover {
      background: rgb(255 255 255 / 0.16);
    }
    .corner :is(a, button):focus-visible {
      outline-color: #fff;
    }
    .brand {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      min-width: 0;
      height: 100%;
      color: var(--on-neon);
      text-decoration: none;
    }
    .brand ui-logo {
      translate: 0 calc((0.5 - var(--capitals)) * 1em);
    }
    /* Under the band, a little darker than the page. */
    .side {
      position: fixed;
      top: var(--band);
      left: 0;
      z-index: 4;
      display: flex;
      flex-direction: column;
      width: var(--side);
      height: calc(100dvh - var(--band));
      border-right: 1px solid var(--line);
      background: var(--menu);
    }
    .side > app-whose:has(details) {
      margin: 12px 12px 0;
    }
    /* Only the entries scroll; the person stays at the bottom. */
    .groups {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 6px;
      min-height: 0;
      padding: 12px;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
    }
    .plain {
      display: flex;
      flex-direction: column;
      gap: 1px;
      padding: 0 4px;
    }
    /* A pillar in a thin frame; the one of the open screen unfolded, the others one line. */
    .pillar {
      --inset: 4px;
      display: flex;
      flex-direction: column;
      gap: 1px;
      padding: calc(var(--inset) - 1px);
      border: 1px solid var(--menu-edge);
      border-radius: var(--radius);
      background: rgb(255 255 255 / 0.5);
    }
    .side a {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 34px;
      padding: 0 10px;
      border-radius: var(--radius-s);
      color: var(--text);
      text-decoration: none;
      scroll-margin: 12px;
    }
    .side a:not(.head) > ui-icon {
      color: var(--text-2);
    }
    /* Inside a frame the corner runs beside the corner of the frame. */
    .pillar :is(a, .count) {
      border-radius: calc(var(--radius) - var(--inset));
    }
    .side a:hover {
      background: var(--menu-hover);
    }
    .side a:focus-visible {
      outline-offset: -2px;
    }
    .side a.on {
      background: color-mix(in srgb, var(--accent) 15%, #fff);
      font-weight: 500;
    }
    .side a.up {
      font-weight: 500;
    }
    .side a > span {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .side .head {
      min-height: 38px;
      font-weight: 500;
    }
    .head > ui-icon:first-child {
      color: var(--accent);
    }
    .head > .fold {
      color: var(--text-2);
    }
    /* The number of reminders is a button of its own over the end of its entry, as high as the entry. */
    .line {
      position: relative;
      display: flex;
      flex-direction: column;
    }
    .side a.counted > span {
      margin-right: 30px;
    }
    .count {
      position: absolute;
      top: 0;
      right: 2px;
      bottom: 0;
      display: grid;
      place-items: center;
      min-width: 36px;
      padding: 0 6px;
      border: 0;
      border-radius: var(--radius-s);
      background: none;
    }
    .head + .count {
      right: 26px;
    }
    .count:hover {
      background: var(--menu-hover);
    }
    .count:focus-visible {
      outline-offset: -2px;
    }
    em {
      min-width: 22px;
      padding: 0 6px;
      border-radius: var(--round);
      background: var(--accent);
      color: #fff;
      font-size: var(--type-s);
      font-style: normal;
      font-weight: 500;
      line-height: 20px;
      text-align: center;
    }
    /* Views of a screen hang on a tree under its icon, without icons of their own. */
    .tree {
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .side .tree a {
      position: relative;
      min-height: 30px;
      padding-left: 38px;
      font-size: var(--type-m);
    }
    .tree a::before {
      content: '';
      position: absolute;
      top: -1px;
      left: 18px;
      width: 13px;
      height: calc(50% + 1px);
      border: solid var(--tree);
      border-width: 0 0 1px 1px;
      border-bottom-left-radius: var(--radius-xs);
    }
    .tree li:not(:last-child) a::before {
      border-left: 0;
      border-radius: 0;
    }
    .tree b {
      position: absolute;
      inset: -1px auto 0 18px;
      width: 1px;
      background: var(--tree);
    }
    .tree li:last-child b,
    .tree u {
      display: none;
    }
    /* Icons only: every icon where it was, the names for a screen reader and in a tip on pointing and on focus. */
    :host([data-menu='icons']) .side a > span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    :host([data-menu='icons']) .groups {
      overflow-x: hidden;
      scrollbar-width: none;
    }
    :host([data-menu='icons']) .side a {
      position: relative;
    }
    :host([data-menu='icons']) .fold {
      display: none;
    }
    /* On the corner of the icon, reaching out of the entry, so the entry keeps room to be hit. */
    :host([data-menu='icons']) .count,
    :host([data-menu='icons']) .head + .count {
      right: -14px;
      place-items: start center;
      min-width: 26px;
      padding: 1px 0 0;
    }
    :host([data-menu='icons']) em {
      min-width: 18px;
      padding: 0 5px;
      font-size: var(--type-xs);
      line-height: 18px;
    }
    :host([data-menu='icons']) .side .tree a {
      padding-left: 0;
    }
    :host([data-menu='icons']) .tree a::before {
      width: 10px;
    }
    :host([data-menu='icons']) .tree u {
      display: block;
      position: absolute;
      top: 50%;
      left: 28px;
      width: 6px;
      height: 6px;
      margin-top: -3.5px;
      border-radius: var(--round);
      background: var(--tree-dot);
    }
    :host([data-menu='icons']) .tree .on u {
      background: var(--accent);
      box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--accent) 25%, #fff);
    }
    :host([data-menu='hidden']) .side {
      display: none;
    }
    .tip {
      position: fixed;
      z-index: 7;
      padding: 4px 8px;
      border-radius: var(--radius-s);
      background: var(--text);
      color: #fff;
      font-size: var(--type-s);
      white-space: nowrap;
      pointer-events: none;
      transform: translateY(-50%);
    }
    .foot {
      flex: none;
      padding: 8px 12px;
      border-top: 1px solid var(--menu-edge);
    }
    /* The header of a screen reaches the edges, so the space beside the content is inside. */
    main {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      grid-column: 2;
      container-type: inline-size;
      min-width: 0;
      outline: 0;
    }
    .page {
      --edge: max(36px, (100cqi - 1208px) / 2);
      position: relative;
      display: flex;
      flex: 1;
      flex-direction: column;
      padding: 0 var(--edge) 20px;
    }
    /* The band before the first screen brings its own. */
    :host::before {
      content: '';
      position: absolute;
      z-index: -1;
      inset: 0 0 auto;
      height: var(--band);
      background: var(--neon-header);
    }
    .waiting {
      visibility: hidden;
    }
    /* A quick answer shows no placeholder at all. */
    .wait {
      visibility: visible;
      position: absolute;
      inset: calc(var(--band) + 40px) var(--edge) auto;
      animation: come 0.2s 0.15s both;
    }
    @keyframes come {
      from {
        opacity: 0;
      }
    }
    .switch {
      margin-block: 20px;
    }
    .switch p {
      margin: 0 0 8px;
    }
    @media (pointer: coarse) {
      .side a,
      .count {
        min-height: 44px;
      }
    }
    @media (max-width: 960px) {
      :host {
        display: block;
      }
      .corner,
      .side,
      .tip,
      :host::before {
        display: none;
      }
      .page {
        --edge: 16px;
        padding-bottom: calc(104px + env(safe-area-inset-bottom));
      }
      .wait {
        top: 140px;
      }
    }
  `,
})
export class Shell {
  protected readonly auth = inject(Auth);
  private readonly whoseMenu = viewChild(WhoseMenu);
  protected readonly tone = computed(() => this.whoseMenu()?.myTone() ?? 0);
  protected readonly features = inject(Features);
  private readonly admin = inject(ServerAdmin);
  protected readonly searching = signal(false);
  protected readonly phone = inject(Phone);
  protected readonly side = inject(SideMenu);
  protected readonly look = computed(() => MENU_STATES[this.side.state()]);
  private readonly router = inject(Router);
  /** The screen shows at once, when it has its first data; only its header stands from the start. */
  protected readonly settled = inject(Settled);
  private path = '';
  /** Every navigation also asks again for the layout, so data added elsewhere shows its proposal. */
  protected readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      tap(() => {
        void this.features.load();
        void this.reminders.load();
        void this.admin.load();
        this.phone.visit(this.router.url);
        if (pathOf(this.router.url) !== this.path) this.settled.begin();
        this.path = pathOf(this.router.url);
        this.arrive();
      }),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly pillar = computed(() => pillarOf(this.url()));
  protected readonly nav = computed(() =>
    NAV.filter((g) => this.features.on(g.feature))
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (i) =>
            this.features.on(i.feature) && this.features.uses(i.method) && (!i.adults || this.auth.adult()),
        ),
      }))
      .filter((g) => g.items.length),
  );
  protected readonly all = computed(() => this.nav().flatMap((g) => g.items));
  protected readonly screens = computed(() => [
    ...this.all(),
    ...ASIDE.filter((i) => this.features.on(i.feature) && (!i.adults || this.auth.adult())),
    ...(this.features.uses(CREST.method) ? [CREST] : []),
    ACCOUNT,
    HOUSEHOLD,
    APP_SETTINGS,
    ...(this.admin.on() ? [ADMIN] : []),
  ]);
  /** The pillar of the open screen; outside them the last one open, at first the first one that is on. */
  protected readonly unfolded = computed(() => {
    const on = this.nav().filter((g) => g.pillar);
    const last = this.phone.pillar();
    const here = this.pillar();
    return (on.find((g) => g.pillar === here) ?? on.find((g) => g.pillar === last) ?? on[0])?.pillar ?? null;
  });
  private readonly live = inject(ScreenViews).views;
  /** Views of the open screen under its entry: as its header gives them, or as the menu knows them until then. */
  protected readonly trees = computed(() => {
    const trees = new Map<string, { views: ReturnType<typeof shownViews>; on: boolean }>();
    const entry = this.all().find((i) => i.path === this.current());
    const live = this.live();
    const views = live?.[0]?.path === entry?.path ? live : entry?.live ? null : entry?.views;
    if (entry && views && views.length > 1) {
      const shown = shownViews(views, this.url(), this.router.parseUrl(this.url()).queryParams);
      trees.set(entry.path, { views: shown, on: shown.some((v) => v.on) });
    }
    return trees;
  });
  protected dueOf(g: NavGroup) {
    return g.items.flatMap((i) => this.dueIn().get(i.path) ?? []);
  }
  /** A folded pillar opens the screen left in it. */
  protected goTo(g: NavGroup, e: MouseEvent) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    void this.router.navigateByUrl(this.phone.open(g));
  }
  /** The name of an icon, while names are hidden. */
  protected readonly tip = signal<{ text: string; top: number; left: number } | null>(null);
  protected point(e: Event) {
    const on = (e.target as Element).closest('a, button');
    const text = on?.querySelector(':scope > span')?.firstChild?.textContent?.trim();
    if (this.side.state() !== 'icons' || !on || !text) return this.tip.set(null);
    const r = on.getBoundingClientRect();
    this.tip.set({ text, top: r.top + r.height / 2, left: r.right + 10 });
  }
  protected readonly reminders = inject(Reminders);
  /** Where a reminder is counted: by the menu entry it is about; without one, by the dashboard. */
  private placeOf(r: DueReminder) {
    return (r.link && currentOf(r.link, this.all())) || '/dashboard';
  }
  /** Reminders not done yet, by the place they are counted at. */
  protected readonly dueIn = computed(() => {
    const lists = new Map<string, DueReminder[]>();
    for (const r of this.reminders.state()?.due ?? []) {
      const key = this.placeOf(r);
      lists.set(key, [...(lists.get(key) ?? []), r]);
    }
    return lists;
  });
  /** The places whose reminders the window shows, while it is open. */
  private readonly windowPlaces = signal<string[]>([]);
  protected readonly windowOpen = signal(false);
  protected readonly windowDue = computed(() =>
    this.windowPlaces().flatMap((p) => this.dueIn().get(p) ?? []),
  );
  /** Gets the focus back once the window closes; the other when the number is gone by then. */
  private opener: { button: HTMLElement | null; back: HTMLElement | null } = { button: null, back: null };
  protected openDue(due: DueReminder[], from: Event | HTMLElement) {
    const button = from instanceof Event ? (from.currentTarget as HTMLElement) : null;
    const back = from instanceof Event ? (button?.previousElementSibling as HTMLElement | null) : from;
    this.opener = { button, back };
    this.windowPlaces.set([...new Set(due.map((r) => this.placeOf(r)))]);
    this.windowOpen.set(true);
    void this.reminders.load();
  }
  protected closeDue() {
    this.windowOpen.set(false);
    const { button, back } = this.opener;
    setTimeout(() => {
      const to = button?.isConnected ? button : back?.isConnected ? back : null;
      if (to && document.activeElement !== to) focusOn(to);
    });
  }
  protected showText(n: number) {
    return tr('shell.showReminders', { count: plural(n, 'shell.reminderCount') });
  }
  /** A screen opened by its address while its pillar or add-on is off: it still works and offers to switch on. */
  protected readonly offHere = computed(() => {
    const id = this.features.layout() && featuresOf(this.url()).find((f) => !this.features.on(f));
    return id ? feature(id) : null;
  });
  /**
   * A screen of a budget or of payments the household does not use, opened by its address: it still works and
   * offers to switch on. Envelopes and 50/30/20 offer it on their own screens.
   */
  protected readonly methodOffHere = computed(() => {
    const url = this.url();
    if (!this.features.layout() || this.offHere() || currentOf(url, this.all())) return null;
    const items = NAV.flatMap((g) => g.items);
    const m = items.find((i) => i.path === currentOf(url, items))?.method;
    return (m === 'budget' || m === 'bills') && !this.features.uses(m) ? m : null;
  });
  protected readonly proposals = computed(() =>
    this.features.proposals().filter((f) => f.id !== this.offHere()?.id),
  );
  protected readonly switchError = signal('');
  protected readonly current = computed(() => currentOf(this.url(), [...this.all(), ...PERSON]));
  /** Picks of the open screen, for the entries that show the same accounts. */
  protected picksFor(i: NavItem): Params | null {
    const here = this.all().find((x) => x.path === this.current());
    return i !== here && i.keep && i.keep === here?.keep
      ? keptFrom(this.url(), this.router.parseUrl(this.url()).queryParams)
      : null;
  }

  private readonly announcer = inject(Announcer);
  private screen = screenOf(this.router.url);
  /** A new screen takes the focus to its title, so a screen reader says where one is and Tab goes on from there. */
  private arrive() {
    const now = screenOf(this.router.url);
    const other = now !== this.screen;
    this.screen = now;
    if (other) this.announcer.screenOpened();
    setTimeout(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      const to = document.querySelector<HTMLElement>(
        other ? 'main h1' : lost ? 'app-header [aria-current=page]' : '#nothing',
      );
      if (to) focusOn(to);
    });
  }

  private readonly notices = viewChild.required<TemplateRef<unknown>>('notices');

  constructor() {
    void this.reminders.load(true);
    void this.admin.load(true);
    this.phone.visit(this.router.url);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const shown = inject(ShellNotices);
    effect(() => shown.template.set(this.notices()));
    // The menu scrolls on a low screen; the open entry stays in sight.
    afterRenderEffect(() => {
      this.side.state();
      this.trees();
      if (this.current())
        host.querySelector('.groups [aria-current=page]')?.scrollIntoView({ block: 'nearest' });
    });
  }

  protected shortcut(e: KeyboardEvent) {
    if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      this.phone.sheet.set(null);
      this.searching.set(true);
    }
  }

  protected turnOn(id: FeatureId) {
    return this.change(() => this.features.set({ [id]: true }));
  }

  protected turnOnMethod(m: 'budget' | 'bills') {
    return this.change(() =>
      this.features.setSaving(m === 'bills' ? { bills: true } : { budget: 'envelopes' }),
    );
  }

  protected notNow(id: FeatureId) {
    return this.change(() => this.features.later(id));
  }

  private async change(fn: () => Promise<void>) {
    this.switchError.set('');
    try {
      await fn();
    } catch (e) {
      this.switchError.set(errorText(e));
    }
  }
}
