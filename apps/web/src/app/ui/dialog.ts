import {
  ChangeDetectionStrategy,
  Component,
  effect,
  type ElementRef,
  input,
  model,
  viewChild,
} from '@angular/core';
import { Button } from './button';
import { Icon } from './icon';
import { TranslocoPipe } from '@jsverse/transloco';

/**
 * Modal window; `side` makes it a full-height panel at the right edge. On phones always a sheet from the bottom.
 * Content exists only while it is open.
 */
@Component({
  selector: 'ui-dialog',
  imports: [TranslocoPipe, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #d
      [class.side]="side()"
      (close)="open.set(false)"
      (click)="outside($event)"
      [attr.aria-label]="heading()"
    >
      @if (open()) {
        <div class="panel">
          <header>
            <h2>{{ heading() }}</h2>
            <button
              uiButton="icon"
              type="button"
              [attr.aria-label]="'ui.close' | transloco"
              (click)="d.close()"
            >
              <ui-icon name="close" />
            </button>
          </header>
          <ng-content />
          <div class="visually-hidden" aria-live="polite" data-announcer></div>
        </div>
      }
    </dialog>
  `,
  styles: `
    /* Closed, it takes no place and no gap of a stack. */
    :host {
      display: contents;
    }
    dialog {
      width: min(560px, calc(100vw - 32px));
      max-height: calc(100dvh - 48px);
      --dialog-pad: 24px;
      padding: 0;
      overscroll-behavior: contain;
      border: 0;
      border-radius: var(--radius);
      background: var(--card);
      color: var(--text);
      box-shadow: 0 12px 40px rgb(23 21 28 / 0.16);
    }
    /* Holds the focus only until its content has something to focus. */
    dialog:focus-visible {
      outline: 0;
    }
    dialog.side {
      width: min(480px, 100vw);
      height: 100dvh;
      max-height: 100dvh;
      margin: 0 0 0 auto;
      border-radius: var(--radius) 0 0 var(--radius);
    }
    /* A panel opened by the address comes together with its screen. */
    :host-context(.waiting) dialog {
      visibility: hidden;
    }
    :host-context(.waiting) dialog::backdrop {
      display: none;
    }
    dialog::backdrop {
      background: rgb(23 21 28 / 0.35);
      backdrop-filter: blur(8px);
    }
    dialog.side .panel {
      min-height: 100%;
    }
    .panel {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 18px;
      padding: 0 var(--dialog-pad) var(--dialog-pad);
    }
    header h2 {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    /* Stays in view while the content scrolls, like the buttons in ui-actions. */
    header {
      position: sticky;
      top: 0;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 0 calc(-1 * var(--dialog-pad));
      padding: 14px calc(var(--dialog-pad) - 8px) 12px var(--dialog-pad);
      border-bottom: 1px solid var(--line);
      background: var(--card);
    }
    @media (max-width: 760px) {
      dialog,
      dialog.side {
        --dialog-pad: 16px;
        width: 100%;
        max-width: 100%;
        height: fit-content;
        max-height: calc(100dvh - max(48px, var(--toast-space, 0px) + 8px));
        margin: auto 0 0;
        border-radius: var(--radius) var(--radius) 0 0;
      }
      .panel {
        padding: 0 var(--dialog-pad) var(--dialog-pad);
      }
    }
  `,
})
export class Dialog {
  readonly heading = input.required<string>();
  readonly side = input(false);
  readonly open = model(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('d');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.open() && !el.open) el.showModal();
      else if (!this.open() && el.open) el.close();
    });
  }

  protected outside(e: MouseEvent) {
    const el = this.dialog().nativeElement;
    if (e.target === el) el.close();
  }
}
