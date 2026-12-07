import { computed, inject, Injectable, signal } from '@angular/core';
import { Cue } from '../../enums/cue.enum';
import { parseEnum } from '../../enums/display.enum';
import { EditorLook } from '../../enums/look.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { StorageService } from '../storage/storage.service';
import { scheduleFrame } from '../../utils/schedule.util';
import { MotionDuration } from '../../enums/motion-duration.enum';

const DURATION_FALLBACK_MS: Record<MotionDuration, number> = {
  press: 120,
  fast: 150,
  slow: 200,
  sheet: 260,
};
const EASE_OUT_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** Inserted objects found after a pop; more than this means the page was redrawn, so nothing is singled out. */
const MAX_POPPED = 3;
const POPPABLE = '.dx-pages img, .dx-pages .dx-anchor, .dx-pages table';

/**
 * Simple or Advanced design for this editor, written as `data-look` on its root, which every
 * Advanced style keys off. While the header shows the switch, the person's choice is remembered;
 * otherwise the host's `advancedLook.start` decides. Also runs the Advanced design's scripted
 * motion (Web Animations), which never plays in Simple or under reduced motion.
 */
@Injectable()
export class AppearanceService {
  private readonly storage = inject(StorageService);
  private readonly features = inject(EditorFeaturesService);
  private root: HTMLElement | null = null;
  private readonly chosen = signal<EditorLook | null>(this.readChoice());
  readonly switchShown = computed(() => this.features.advancedLook().switch);
  readonly look = computed(() => {
    const feature = this.features.advancedLook();
    return feature.switch ? (this.chosen() ?? feature.start) : feature.start;
  });
  readonly advanced = computed(() => this.look() === EditorLook.Advanced);

  attach(root: HTMLElement): void {
    this.root = root;
    this.apply();
  }

  /** Writes the look again after the features change. */
  refresh(): void {
    this.apply();
  }

  setLook(look: EditorLook): void {
    this.chosen.set(look);
    this.storage.writeText(StorageKey.Look, look);
    this.apply();
  }

  toggle(): void {
    this.setLook(this.advanced() ? EditorLook.Simple : EditorLook.Advanced);
  }

  /** The editor's own motion choice first (display panel), then the operating system's. */
  reducedMotion(): boolean {
    const motion = this.root?.dataset['motion'];
    if (motion === 'reduce') return true;
    if (motion === 'full') return false;
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  motionAllowed(): boolean {
    return this.advanced() && !this.reducedMotion();
  }

  durationMs(name: MotionDuration): number {
    const raw = this.root
      ? getComputedStyle(this.root).getPropertyValue(`--wce-dur-${name}`).trim()
      : '';
    const value = parseFloat(raw);
    if (!raw || Number.isNaN(value)) return DURATION_FALLBACK_MS[name];
    return raw.endsWith('ms') ? value : raw.endsWith('s') ? value * 1000 : value;
  }

  /** Plays a transform/opacity animation in the Advanced design only; null when motion is off. */
  animate(
    el: Element,
    keyframes: Keyframe[],
    duration: MotionDuration,
    options: KeyframeAnimationOptions = {}
  ): Animation | null {
    if (!this.motionAllowed() || typeof (el as HTMLElement).animate !== 'function') return null;
    return (el as HTMLElement).animate(keyframes, {
      duration: this.durationMs(duration),
      easing: EASE_OUT_EXPO,
      ...options,
    });
  }

  popIn(el: Element): Animation | null {
    return this.animate(
      el,
      [
        { opacity: 0, transform: 'scale(0.92)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      MotionDuration.Sheet
    );
  }

  /** A short 3D turn of the page's thumbnail, towards the reading direction, when the current page changes. */
  pageTurn(rail: HTMLElement, page: number, forward: boolean): Animation | null {
    if (!this.motionAllowed()) return null;
    const paper = rail.querySelector(`.dx-thumb[data-page="${page}"] .dx-thumb-paper`);
    if (!paper) return null;
    const rtl = getComputedStyle(rail).direction === 'rtl';
    const sign = (forward ? -1 : 1) * (rtl ? -1 : 1);
    return this.animate(
      paper,
      [
        {
          transform: `perspective(600px) rotateY(${sign * 28}deg)`,
          transformOrigin: forward !== rtl ? 'left center' : 'right center',
          opacity: 0.6,
        },
        {
          transform: 'perspective(600px) rotateY(0deg)',
          transformOrigin: forward !== rtl ? 'left center' : 'right center',
          opacity: 1,
        },
      ],
      MotionDuration.Sheet
    );
  }

  /** Reacts to an outcome cue with motion: an insert pops the new object in once it is drawn. */
  react(cue: Cue): void {
    if (cue !== Cue.Pop || !this.root || !this.motionAllowed()) return;
    const root = this.root;
    const before = new Set(root.querySelectorAll(POPPABLE));
    const after = () => {
      const fresh = Array.from(root.querySelectorAll(POPPABLE)).filter(el => !before.has(el));
      if (fresh.length && fresh.length <= MAX_POPPED) fresh.forEach(el => this.popIn(el));
    };
    scheduleFrame(() => scheduleFrame(after));
  }

  private apply(): void {
    if (this.root) this.root.dataset['look'] = this.look();
  }

  private readChoice(): EditorLook | null {
    const saved = this.storage.readText(StorageKey.Look);
    return saved === null ? null : parseEnum(EditorLook, saved, EditorLook.Simple);
  }
}
