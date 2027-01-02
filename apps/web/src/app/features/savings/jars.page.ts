import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Failure } from '../../core/failure';
import { Api, get } from '../../core/api';
import { Features } from '../../core/features';
import { Auth } from '../../core/auth';
import { Submit } from '../../core/submit';
import {
  Button,
  Card,
  Details,
  Empty,
  Icon,
  longMonth,
  Meter,
  MoneyPipe,
  Notice,
  Pill,
  Skeleton,
  Stat,
  Stats,
  Jar as JarPicture,
  money,
  ShareButton,
  Toast,
} from '../../ui';
import { today } from '../../core/today';
import { JarDeposit } from './jar-deposit';
import { JarForm } from './jar-form';
import { ShareGoal } from './share-goal';
import { type Jar, type JarList, type Overview, behind } from './model';
import { tr } from '../../core/i18n';
import { TranslocoPipe } from '@jsverse/transloco';
import { Header } from '../../shell/header';
import { HeaderAction } from '../../shell/header-action';

/** Jars: a goal, a due month, a monthly amount and how to catch up. */
@Component({
  selector: 'app-jars-page',
  imports: [
    JarPicture,
    Failure,
    Header,
    HeaderAction,
    TranslocoPipe,
    Stats,
    Button,
    Card,
    Details,
    Empty,
    Icon,
    JarDeposit,
    JarForm,
    Meter,
    MoneyPipe,
    Notice,
    Pill,
    RouterLink,
    ShareButton,
    ShareGoal,
    Skeleton,
    Stat,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './jars.page.html',
  styleUrl: './savings.page.css',
})
export class JarsPage {
  private readonly api = inject(Api);
  private readonly features = inject(Features);
  protected readonly canWrite = inject(Auth).canWrite;
  protected readonly day = today();
  protected readonly list = get<JarList>(() => ({ url: 'savings/jars', query: { day: this.day } }));
  protected readonly overview = get<Overview>(() => ({ url: 'savings', query: { day: this.day } }));

  protected readonly act = new Submit();
  private readonly toast = inject(Toast);
  protected readonly editing = signal(false);
  protected readonly depositing = signal(false);
  protected readonly target = signal<Jar | null>(null);
  protected readonly sharing = signal<Jar | null>(null);
  protected readonly sharingOpen = signal(false);

  protected add() {
    this.target.set(null);
    this.editing.set(true);
  }
  protected edit(j: Jar) {
    this.target.set(j);
    this.editing.set(true);
  }
  protected openShare(j: Jar) {
    this.sharing.set(j);
    this.sharingOpen.set(true);
  }
  protected deposit(j: Jar) {
    this.target.set(j);
    this.depositing.set(true);
  }
  protected refresh(m: string) {
    if (m) this.toast.success(m);
    this.list.reload();
  }

  protected async enable() {
    if (!(await this.act.run(() => this.api.put('savings', { jars: true })))) return;
    this.toast.success(tr('savings.jarsAddonOn'));
    this.overview.reload();
    void this.features.load();
  }

  protected readonly behind = behind;
  protected share = (j: Jar) => Math.min(1, j.saved / j.target!);
  protected terms(j: Jar) {
    const monthly = tr('savings.monthlyAmount', { amount: money(j.monthly) });
    return j.due ? tr('savings.withDue', { monthly, due: longMonth(j.due) }) : monthly;
  }
}
