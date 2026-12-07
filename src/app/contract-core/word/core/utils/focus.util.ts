/** Toolbar presses must not take focus from the editor, except on real text fields. */
export function keepEditorFocus(e: MouseEvent): void {
  if (e.target instanceof Element && e.target.closest('input, textarea')) return;
  e.preventDefault();
}

const TABBABLE = 'button, input, select, textarea, a[href], [tabindex]';

function firstTabbable(region: HTMLElement): HTMLElement | null {
  const found = [...region.querySelectorAll<HTMLElement>(TABBABLE)].find(
    el => !el.matches(':disabled') && el.getAttribute('tabindex') !== '-1'
  );
  return found ?? null;
}

/**
 * F6 and Shift+F6: moves the keyboard from the page to the first control of each region in turn
 * (`regions` are selectors under `root`) and back to the page, so the page never traps it.
 * Regions with nothing to focus are skipped. Returns false when there is nowhere else to go.
 */
export function cycleFocusRegion(
  root: HTMLElement,
  regions: string[],
  back: boolean,
  focusPage: () => void
): boolean {
  const stops = regions
    .map(selector => root.querySelector<HTMLElement>(selector))
    .filter((region): region is HTMLElement => !!region && !!firstTabbable(region));
  if (!stops.length) return false;
  const here = stops.findIndex(region => region.contains(document.activeElement));
  const size = stops.length + 1;
  const next = (here + 1 + (back ? -1 : 1) + size) % size;
  if (next === 0) focusPage();
  else firstTabbable(stops[next - 1])?.focus();
  return true;
}
