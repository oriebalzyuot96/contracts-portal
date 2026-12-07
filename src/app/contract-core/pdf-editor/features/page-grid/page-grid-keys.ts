import { PageGridAction } from '../../enums/page-grid-action.enum';
import { PageGridCommand } from '../../enums/page-grid-command.enum';
import type { PageGridActionButton } from '../../types/page-grid.types';
import type { FocusStepContext } from '../../models/page-grid-focus-step-context.model';
/** How many pages an arrow, Page or Home / End key moves the focus; null for any other key. */
export function focusStep(key: string, context: FocusStepContext): number | null {
  const forward = context.rtl ? -1 : 1;
  const screen = context.columns * Math.max(1, context.rowsPerScreen);
  switch (key) {
    case 'ArrowRight':
      return forward;
    case 'ArrowLeft':
      return -forward;
    case 'ArrowDown':
      return context.columns;
    case 'ArrowUp':
      return -context.columns;
    case 'PageDown':
      return screen;
    case 'PageUp':
      return -screen;
    case 'Home':
      return -context.count;
    case 'End':
      return context.count;
    default:
      return null;
  }
}

/** The grid's buttons; `disabled` while nothing is chosen or a change is running. */
export function gridActions(disabled: boolean, canExtract: boolean): PageGridActionButton[] {
  const button = (action: PageGridAction, icon: string, label: string): PageGridActionButton => ({
    action,
    icon,
    label,
    disabled,
  });
  return [
    button(PageGridAction.RotateLeft, 'rotate_left', 'PDF_EDITOR_ROTATE_LEFT_90'),
    button(PageGridAction.RotateRight, 'rotate_right', 'PDF_EDITOR_ROTATE_RIGHT_90'),
    button(PageGridAction.Duplicate, 'content_copy', 'PDF_EDITOR_PAGE_GRID_DUPLICATE'),
    ...(canExtract
      ? [button(PageGridAction.Extract, 'file_download', 'PDF_EDITOR_PAGE_GRID_EXTRACT')]
      : []),
    button(PageGridAction.Delete, 'delete', 'PDF_EDITOR_PAGE_GRID_DELETE'),
  ];
}

/** The command a key stands for, or null when it is not one. */
export function keyCommand(event: {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}): PageGridCommand | null {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    return PageGridCommand.SelectAll;
  }
  switch (event.key) {
    case ' ':
      return PageGridCommand.Toggle;
    case 'Enter':
      return PageGridCommand.Open;
    case 'Delete':
    case 'Backspace':
      return PageGridCommand.Delete;
    default:
      return null;
  }
}

/** Keeps Tab inside `root`: from its last stop to its first, and back. */
export function trapTab(root: HTMLElement | undefined, event: KeyboardEvent): void {
  if (!root) return;
  const stops = [
    ...root.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex="0"]'),
  ].filter(element => element.offsetParent !== null);
  if (!stops.length) return;
  const active = document.activeElement;
  if (event.shiftKey && active === stops[0]) {
    event.preventDefault();
    stops[stops.length - 1].focus();
  } else if (!event.shiftKey && active === stops[stops.length - 1]) {
    event.preventDefault();
    stops[0].focus();
  }
}
