/** How a whole-page change animates: a circle growing from the click, or a soft cross-fade. */
export enum ViewTransitionKind {
  Reveal = 'reveal',
  Fade = 'fade',
}

interface ViewTransitionLike {
  readonly finished: Promise<void>;
  readonly ready?: Promise<void>;
  readonly updateCallbackDone?: Promise<void>;
  skipTransition?: () => void;
}

type TransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

interface RunningTransition {
  transition?: ViewTransitionLike;
  readonly applies: (() => void)[];
  updated: boolean;
}

const KIND_ATTR = 'vt';
const TO_ATTR = 'vtTo';
const ORIGIN_X = '--vt-x';
const ORIGIN_Y = '--vt-y';
const running = new WeakMap<Document, RunningTransition>();
const ignore = (): void => undefined;

/** The panel's motion choice wins; "system" follows the operating system. */
export function prefersReducedMotion(doc: Document): boolean {
  const motion = doc.documentElement.dataset['motion'];
  if (motion === 'reduce') return true;
  if (motion === 'full' || motion === 'scenes') return false;
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** How fast idle scene motion runs under the Gentle choice, against 1 at full motion. */
export const GENTLE_PACE = 0.4;

/**
 * How fast a scene's idle motion runs: 0 when motion is reduced (the scene is drawn still),
 * GENTLE_PACE for Gentle, 1 otherwise.
 */
export function scenePace(doc: Document): number {
  if (prefersReducedMotion(doc)) return 0;
  if (doc.documentElement.dataset['motion'] === 'scenes') {
    return 0;
  }
  return doc.documentElement.dataset['motion'] === 'gentle' ? GENTLE_PACE : 1;
}

/**
 * Applies a whole-page change inside a view transition, so the old page animates into the new
 * one. Browsers without view transitions, and reduced motion, apply it at once. Changes made while
 * a transition is still taking its snapshot join that transition instead of starting another.
 * `to` (for example `dark`) lets the styles pick a direction for the reveal.
 */
export function runViewTransition(
  doc: Document,
  apply: () => void,
  kind: ViewTransitionKind = ViewTransitionKind.Fade,
  to?: string
): void {
  const tdoc = doc as TransitionDocument;
  if (typeof tdoc.startViewTransition !== 'function' || prefersReducedMotion(doc)) {
    apply();
    return;
  }
  const current = running.get(doc);
  if (current && !current.updated) {
    current.applies.push(apply);
    return;
  }
  current?.transition?.skipTransition?.();

  const root = doc.documentElement;
  root.dataset[KIND_ATTR] = kind;
  if (to) root.dataset[TO_ATTR] = to;
  else delete root.dataset[TO_ATTR];

  const entry: RunningTransition = { applies: [apply], updated: false };
  const transition = tdoc.startViewTransition.call(doc, () => {
    entry.updated = true;
    for (const update of entry.applies) update();
  });
  entry.transition = transition;
  running.set(doc, entry);
  transition.ready?.catch(ignore);
  transition.updateCallbackDone?.catch(ignore);

  const done = (): void => {
    if (running.get(doc) === entry) running.delete(doc);
    if (root.dataset[KIND_ATTR] === kind) {
      delete root.dataset[KIND_ATTR];
      delete root.dataset[TO_ATTR];
    }
  };
  transition.finished.then(done, done);
}

/** Starts the next reveal from the centre of `element`, for changes made from the keyboard. */
export function setViewTransitionOrigin(doc: Document, element: Element): void {
  const rect = element.getBoundingClientRect();
  const root = doc.documentElement;
  root.style.setProperty(ORIGIN_X, `${Math.round(rect.left + rect.width / 2)}px`);
  root.style.setProperty(ORIGIN_Y, `${Math.round(rect.top + rect.height / 2)}px`);
}

/**
 * Remembers where the last click or tap was, so a reveal grows from the button that was pressed.
 * A key press clears it and the reveal starts from the top centre. Returns the cleanup.
 */
export function trackViewTransitionOrigin(doc: Document): () => void {
  const root = doc.documentElement;
  const onDown = (event: PointerEvent): void => {
    root.style.setProperty(ORIGIN_X, `${Math.round(event.clientX)}px`);
    root.style.setProperty(ORIGIN_Y, `${Math.round(event.clientY)}px`);
  };
  const onKey = (): void => {
    root.style.removeProperty(ORIGIN_X);
    root.style.removeProperty(ORIGIN_Y);
  };
  doc.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  doc.addEventListener('keydown', onKey, { capture: true, passive: true });
  return () => {
    doc.removeEventListener('pointerdown', onDown, { capture: true });
    doc.removeEventListener('keydown', onKey, { capture: true });
  };
}
