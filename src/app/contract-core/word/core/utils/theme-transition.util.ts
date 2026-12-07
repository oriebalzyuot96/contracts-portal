import { ThemeMode } from '../enums/theme.enum';

/** `startViewTransition` where the browser has it (Chromium, Safari 18). */
interface ThemeTransition {
  readonly finished: Promise<void>;
  readonly ready: Promise<void>;
  skipTransition(): void;
}
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => ThemeTransition };

/**
 * Read by the editor's theme-transition styles. `data-theme-to` on the editor root gives it its own
 * view-transition name, so only the editor is animated. The reveal origin and the fade of the old
 * theme are custom properties on <html>, because the transition pseudo-elements inherit from there;
 * they are prefixed, set only while the transition runs, and removed when it ends.
 */
const ATTR_TO = 'themeTo';
const ORIGIN_X = '--wce-theme-x';
const ORIGIN_Y = '--wce-theme-y';
const FADE = '--wce-theme-fade';
const FADES: Record<ThemeMode, string> = { [ThemeMode.Dark]: 'wce-theme-dusk', [ThemeMode.Light]: 'wce-theme-dawn' };

let running: ThemeTransition | null = null;
/** Last press inside the editor, relative to the editor's box; null after a key press. */
const origins = new WeakMap<HTMLElement, { x: number; y: number } | null>();

/** The motion choice on the editor root (data-motion) wins; System follows the operating system. */
export function prefersReducedMotion(root?: HTMLElement): boolean {
  const choice = root?.dataset['motion'];
  if (choice === 'reduce') return true;
  if (choice === 'full') return false;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Starts the next reveal from the centre of `el` (the option that was chosen), for pointer and keyboard alike. */
export function setThemeOrigin(root: HTMLElement, el: Element): void {
  const r = el.getBoundingClientRect();
  const box = root.getBoundingClientRect();
  origins.set(root, { x: Math.round(r.left + r.width / 2 - box.left), y: Math.round(r.top + r.height / 2 - box.top) });
}

/**
 * Switches the editor's theme with the new one opening as a soft circle from the last pointer press,
 * while the old one dims toward dark or brightens toward light. Without the API, or with reduced
 * motion, the theme changes at once.
 */
export function runThemeTransition(root: HTMLElement, apply: () => void, to: ThemeMode): void {
  const doc = document as TransitionDocument;
  if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion(root)) {
    apply();
    return;
  }
  running?.skipTransition();
  const html = document.documentElement.style;
  const origin = origins.get(root);
  if (origin) {
    html.setProperty(ORIGIN_X, `${origin.x}px`);
    html.setProperty(ORIGIN_Y, `${origin.y}px`);
  }
  html.setProperty(FADE, FADES[to]);
  root.dataset[ATTR_TO] = to;
  const transition = doc.startViewTransition.call(document, apply);
  running = transition;
  transition.ready.catch(() => undefined);
  const done = () => {
    if (running !== transition) return;
    running = null;
    delete root.dataset[ATTR_TO];
    for (const p of [ORIGIN_X, ORIGIN_Y, FADE]) html.removeProperty(p);
  };
  transition.finished.then(done, done);
}

/** Keeps the reveal centred on the pointer; a keyboard switch starts from the top centre. */
export function trackThemeOrigin(root: HTMLElement): () => void {
  const onDown = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    origins.set(root, { x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) });
  };
  const onKey = () => origins.set(root, null);
  root.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  root.addEventListener('keydown', onKey, { capture: true, passive: true });
  return () => {
    root.removeEventListener('pointerdown', onDown, { capture: true });
    root.removeEventListener('keydown', onKey, { capture: true });
    origins.delete(root);
  };
}
