import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
} from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { Button } from './button';
import { Icon } from './icon';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';
interface Words {
  kind: ToastKind;
  text: string;
  action: string;
}

@Component({
  selector: 'ui-toast',
  imports: [Button, Icon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-icon class="mark" [name]="data.kind" [size]="22" />
    <p>{{ data.text }}</p>
    @if (data.action) {
      <button uiButton="secondary" [small]="true" type="button" (click)="ref.dismissWithAction()">
        {{ data.action }}
      </button>
    }
    <button uiButton="icon" type="button" [attr.aria-label]="'ui.close' | transloco" (click)="ref.dismiss()">
      <ui-icon name="close" [size]="18" />
    </button>`,
  host: { '[class]': 'data.kind', 'data-testid': 'toast' },
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 6px 6px 6px 14px;
      border: 1px solid var(--message-info-line);
      border-radius: var(--radius);
      background: var(--message-info);
      color: var(--text);
      font-size: var(--type-m);
      line-height: 1.45;
      --mark: var(--message-info-icon);
    }
    :host(.success) {
      border-color: var(--message-success-line);
      background: var(--message-success);
      --mark: var(--message-success-icon);
    }
    :host(.warning) {
      border-color: var(--message-warning-line);
      background: var(--message-warning);
      --mark: var(--message-warning-icon);
    }
    :host(.error) {
      border-color: var(--message-error-line);
      background: var(--message-error);
      --mark: var(--message-error-icon);
    }
    .mark {
      flex: none;
      color: var(--mark);
    }
    p {
      flex: 1;
      min-width: 0;
      margin: 0;
      padding-block: 6px;
      overflow-wrap: anywhere;
    }
    button {
      flex: none;
    }
  `,
})
export class ToastView {
  protected readonly data = inject<Words>(MAT_SNACK_BAR_DATA);
  protected readonly ref = inject(MatSnackBarRef);

  constructor() {
    // A sheet of a phone keeps its header below the toast (ui-dialog), so its "Close" stays in reach.
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const root = document.documentElement.style;
    const seen = new ResizeObserver(() =>
      root.setProperty('--toast-space', `${el.getBoundingClientRect().bottom}px`),
    );
    seen.observe(el);
    inject(DestroyRef).onDestroy(() => {
      seen.disconnect();
      if (document.querySelectorAll('ui-toast').length <= 1) root.removeProperty('--toast-space');
    });
  }
}

/**
 * The one way to answer an action with a message that floats at the top right (docs/design.md). A new one replaces
 * the last; success and information leave after 5 s, an error or one with an action stays until closed.
 */
@Injectable({ providedIn: 'root' })
export class Toast {
  private readonly bar = inject(MatSnackBar);

  /** `onAction` runs when the person clicks the action, e.g. "Undo". */
  show(kind: ToastKind, text: string, action?: { label: string; onAction: () => void }) {
    const ref = this.bar.openFromComponent<ToastView, Words>(ToastView, {
      data: { kind, text, action: action?.label ?? '' },
      duration: kind === 'error' || action ? 0 : 5000,
      horizontalPosition: 'end',
      verticalPosition: 'top',
      panelClass: 'ui-toast',
      // The toast itself is the live region, so it is said once, also inside an open dialog.
      politeness: kind === 'error' ? 'assertive' : 'polite',
    });
    if (action) ref.onAction().subscribe(action.onAction);
    return ref;
  }

  success(text: string) {
    return this.show('success', text);
  }

  error(text: string) {
    return this.show('error', text);
  }
}
