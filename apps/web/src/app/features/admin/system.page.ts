import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { get } from '../../core/api';
import { Failure } from '../../core/failure';
import { tr } from '../../core/i18n';
import { ServerAdmin } from '../../core/server-admin';
import { Header } from '../../shell/header';
import { ADMIN_VIEWS } from '../../shell/nav';
import { Card, fileSize, moment, Notice, plural, Skeleton } from '../../ui';
import { SettingRow } from '../settings/setting-row';

export interface System {
  version: string;
  commit: string | null;
  publicUrl: string;
  publicUrlSet: boolean;
  signup: string;
  ways: string[];
  provider: { name: string; issuer: string; secretSet: boolean } | null;
  prices: { source: 'off' | 'yahoo' | 'eodhd'; keySet: boolean };
  secretKeySet: boolean;
  outside: { bondTables: boolean; wibor: boolean; salesRegister: boolean };
  mail: { on: boolean; minutes: number };
  copies: {
    kept: number;
    none: 'unset' | 'locked' | null;
    newest: { at: string; size: number; reason: 'daily' | 'update'; version: string } | null;
    failed: { at: string; reason: string } | null;
    warning: boolean;
  };
  waiting: number;
}

const SOURCES: Record<System['prices']['source'], string> = {
  off: tr('admin.off'),
  yahoo: 'Yahoo Finance',
  eodhd: 'EODHD',
};
const SIGNUP: Record<string, string> = {
  first: tr('admin.signupFirst'),
  open: tr('admin.signupOpen'),
  closed: tr('admin.signupClosed'),
};

/** What the server runs with, read only: a secret shows only whether it is set. */
@Component({
  selector: 'app-system-page',
  imports: [Card, Failure, Header, Notice, SettingRow, Skeleton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      <app-header [heading]="'admin.heading' | transloco" [views]="views" />
      @if (system.value(); as s) {
        @if (s.copies.failed && s.copies.warning) {
          <ui-notice kind="warning" data-testid="copy-failed">{{
            'admin.copyFailed' | transloco: { when: when(s.copies.failed.at), reason: s.copies.failed.reason }
          }}</ui-notice>
        }
        <div class="two">
          <ui-card [heading]="'admin.app' | transloco" data-testid="admin-app">
            <div class="list">
              <app-setting-row [label]="'admin.version' | transloco" [value]="s.version" [editable]="false" />
              <app-setting-row
                [label]="'admin.commit' | transloco"
                [value]="s.commit ?? ('admin.unknown' | transloco)"
                [editable]="false"
              />
              <app-setting-row
                [label]="'admin.publicUrl' | transloco"
                [hint]="s.publicUrlSet ? '' : ('admin.publicUrlDefault' | transloco)"
                [value]="s.publicUrl"
                [editable]="false"
              />
            </div>
          </ui-card>
          <ui-card [heading]="'admin.signIn' | transloco" data-testid="admin-sign-in">
            <div class="list">
              <app-setting-row [label]="'admin.ways' | transloco" [value]="ways()" [editable]="false" />
              <app-setting-row
                [label]="'admin.signup' | transloco"
                [value]="signup(s.signup)"
                [editable]="false"
              />
              @if (s.provider; as p) {
                <app-setting-row
                  [label]="'admin.providerSecret' | transloco: { name: p.name }"
                  [hint]="p.issuer"
                  [value]="setText(p.secretSet)"
                  [editable]="false"
                />
              }
            </div>
          </ui-card>
        </div>
        <ui-card [heading]="'admin.copies' | transloco" data-testid="admin-copies">
          <div class="list">
            <app-setting-row
              [label]="'admin.kept' | transloco"
              [value]="s.copies.kept ? plural(s.copies.kept, 'admin.copyCount') : ('admin.off' | transloco)"
              [editable]="false"
            />
            @if (s.copies.none; as none) {
              <app-setting-row
                [label]="'admin.place' | transloco"
                [hint]="(none === 'unset' ? 'admin.placeUnset' : 'admin.placeLocked') | transloco"
                [value]="'admin.placeNone' | transloco"
                [editable]="false"
              />
            }
            <app-setting-row
              [label]="'admin.newest' | transloco"
              [hint]="newestHint()"
              [value]="s.copies.newest ? when(s.copies.newest.at) : ('admin.none' | transloco)"
              [editable]="false"
            />
            <app-setting-row
              [label]="'admin.failed' | transloco"
              [hint]="s.copies.failed?.reason ?? ''"
              [value]="s.copies.failed ? when(s.copies.failed.at) : ('admin.none' | transloco)"
              [editable]="false"
            />
          </div>
        </ui-card>
        <div class="two">
          <ui-card [heading]="'admin.outside' | transloco" data-testid="admin-outside">
            <div class="list">
              <app-setting-row
                [label]="'admin.bondTables' | transloco"
                [value]="onText(s.outside.bondTables)"
                [editable]="false"
              />
              <app-setting-row
                [label]="'admin.wibor' | transloco"
                [value]="onText(s.outside.wibor)"
                [editable]="false"
              />
              <app-setting-row
                [label]="'admin.salesRegister' | transloco"
                [value]="onText(s.outside.salesRegister)"
                [editable]="false"
              />
              <app-setting-row
                [label]="'admin.secretKey' | transloco"
                [hint]="'admin.secretKeyHint' | transloco"
                [value]="setText(s.secretKeySet)"
                [editable]="false"
              />
              <app-setting-row
                [label]="'admin.mailCheck' | transloco"
                [hint]="s.mail.on ? '' : ('admin.mailNoKey' | transloco)"
                [value]="mailText()"
                [editable]="false"
              />
            </div>
          </ui-card>
          <ui-card [heading]="'admin.prices' | transloco" data-testid="admin-prices">
            <div class="list">
              <app-setting-row
                [label]="'admin.priceSource' | transloco"
                [value]="sources[s.prices.source]"
                [editable]="false"
              />
              @if (s.prices.source === 'eodhd') {
                <app-setting-row
                  [label]="'admin.priceKey' | transloco"
                  [value]="setText(s.prices.keySet)"
                  [editable]="false"
                />
              }
            </div>
          </ui-card>
        </div>
      } @else if (system.error()) {
        <app-failure [of]="system" />
      } @else {
        <ui-card><ui-skeleton [lines]="6" /></ui-card>
      }
    </div>
  `,
  styleUrl: '../settings/pillar-settings.css',
})
export class SystemPage {
  protected readonly views = ADMIN_VIEWS;
  protected readonly system = get<System>(() => ({ url: 'admin/system' }));
  protected readonly sources = SOURCES;
  protected readonly when = moment;
  protected readonly plural = plural;

  protected readonly ways = computed(() => {
    const s = this.system.value();
    const names: Record<string, string> = {
      password: tr('admin.password'),
      passkey: tr('admin.passkey'),
      oidc: s?.provider?.name ?? tr('admin.provider'),
    };
    return (s?.ways ?? []).map((w) => names[w] ?? w).join(', ');
  });
  protected readonly newestHint = computed(() => {
    const n = this.system.value()?.copies.newest;
    if (!n) return '';
    return tr('admin.newestHint', {
      size: fileSize(n.size),
      reason: tr(n.reason === 'update' ? 'admin.reasonUpdate' : 'admin.reasonDaily'),
      version: n.version,
    });
  });
  protected readonly mailText = computed(() => {
    const mail = this.system.value()?.mail;
    return mail?.on && mail.minutes > 0
      ? tr('admin.everyMinutes', { minutes: mail.minutes })
      : tr('admin.off');
  });

  constructor() {
    const admin = inject(ServerAdmin);
    // The number by the entry in the menu follows what this page has just read.
    effect(() => {
      const s = this.system.value();
      if (s) admin.seen(s.waiting);
    });
  }

  protected signup(mode: string) {
    return SIGNUP[mode] ?? mode;
  }
  protected setText(set: boolean) {
    return tr(set ? 'admin.set' : 'admin.notSet');
  }
  protected onText(on: boolean) {
    return tr(on ? 'admin.on' : 'admin.off');
  }
}
