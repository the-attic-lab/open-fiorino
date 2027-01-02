import { OverlayContainer } from '@angular/cdk/overlay';
import { Injectable } from '@angular/core';

/**
 * What floats (a toast, a list) goes into the open dialog, as a modal dialog covers and silences the rest of the page.
 * When that dialog closes it goes back to the page and stays open.
 */
@Injectable({ providedIn: 'root' })
export class Overlays extends OverlayContainer {
  constructor() {
    super();
    document.addEventListener('close', () => this._containerElement && this.getContainerElement(), true);
  }

  override getContainerElement(): HTMLElement {
    const el = super.getContainerElement();
    const home = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    if (el.parentElement === home) return el;
    home.append(el);
    // Taking a popover out of the page hides it.
    for (const p of el.querySelectorAll<HTMLElement>(':scope > [popover]')) {
      if (!p.matches(':popover-open')) p.showPopover();
    }
    return el;
  }
}
