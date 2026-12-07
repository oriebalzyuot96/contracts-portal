const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Focus for a dialog: moves it inside on open, keeps Tab within it, and gives it back to whatever
 * had it when the dialog closes.
 */
export class DialogFocus {
  private opener: HTMLElement | null = null;

  /** Remembers what has focus now and focuses `target` (the dialog's heading). */
  enter(target: HTMLElement | null | undefined): void {
    const active = target?.ownerDocument.activeElement;
    if (active instanceof HTMLElement && !target?.contains(active)) this.opener = active;
    target?.focus();
  }

  /** Returns focus to where it was before the dialog opened. */
  leave(): void {
    const opener = this.opener;
    this.opener = null;
    if (opener?.isConnected) opener.focus();
  }

  /** Wraps Tab and Shift+Tab at the dialog's edges. */
  trap(event: KeyboardEvent, dialog: HTMLElement): void {
    if (event.key !== 'Tab') return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = dialog.ownerDocument.activeElement;
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
