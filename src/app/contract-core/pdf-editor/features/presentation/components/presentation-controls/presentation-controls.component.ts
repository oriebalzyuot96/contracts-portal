import { closestOf } from '../../../../pdf-event-target';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import {
  scheduleAfter,
  type Cancel,
} from '../../../../../word/core/utils/schedule.util';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import { PresentationCommand } from '../../../../enums/presentation-command.enum';
import { PresentationFit } from '../../../../enums/presentation-fit.enum';
import {
  commandForKey,
  commandForSwipe,
  isTap,
  pageAfter,
  progressOf,
} from '../../presentation.util';

const HIDE_AFTER_MS = 2800;
const HINT_FOR_MS = 4200;
const REFIT_AFTER_MS = 160;

/**
 * The controls over the pages while presenting: a bar that fades away while the pages are watched
 * and comes back on a move, a tap or a key; arrows, Space, Home and End, and sideways swipes turn
 * the pages in the reading direction; F switches between the whole page and the page width. The
 * screen is kept awake while presenting, where the browser allows it.
 */
@Component({
  selector: 'dc-pdf-presentation-controls',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './presentation-controls.component.html',
  styleUrl: './presentation-controls.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-rtl]': 'rtl()', '[attr.dir]': "rtl() ? 'rtl' : 'ltr'" },
})
export class PresentationControlsComponent {
  /** The page in view, from 0. */
  readonly page = input.required<number>();
  readonly pages = input.required<number>();
  readonly fit = input(PresentationFit.Page);

  readonly goTo = output<number>();
  readonly fitChange = output<PresentationFit>();
  /** The screen changed size: lay the page out again with the same fit. */
  readonly refit = output<void>();
  readonly exit = output<void>();
  /** True while nothing has moved for a while, so the pointer can be hidden too. */
  readonly idleChange = output<boolean>();

  protected readonly Command = PresentationCommand;
  protected readonly Fit = PresentationFit;
  protected readonly rtl = injectIsRtl();
  protected readonly hidden = signal(false);
  protected readonly hintShown = signal(true);
  protected readonly touchFirst = signal(false);
  protected readonly progress = computed(() => progressOf(this.page(), this.pages()));
  protected readonly atStart = computed(() => this.page() <= 0);
  protected readonly atEnd = computed(() => this.page() >= this.pages() - 1);

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private hideTimer: Cancel | null = null;
  private refitTimer: Cancel | null = null;
  /** The pointer is over the bar or the keyboard is in it: the bar stays. */
  private held = false;
  private wakeLock: WakeLockSentinel | null = null;

  constructor() {
    this.touchFirst.set(
      typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches
    );
    afterNextRender(() => {
      this.listen();
      this.reveal();
      void this.keepAwake();
    });
    const hint = scheduleAfter(() => this.hintShown.set(false), HINT_FOR_MS);
    this.destroyRef.onDestroy(() => {
      hint();
      this.hideTimer?.();
      this.refitTimer?.();
      void this.wakeLock?.release().catch(() => undefined);
    });
  }

  protected run(command: PresentationCommand): void {
    this.reveal();
    if (command === PresentationCommand.Exit) {
      this.exit.emit();
      return;
    }
    if (command === PresentationCommand.ToggleFit) {
      this.fitChange.emit(this.fit() === PresentationFit.Page ? PresentationFit.Width : PresentationFit.Page);
      return;
    }
    const target = pageAfter(command, this.page(), this.pages());
    if (target !== null && target !== this.page()) this.goTo.emit(target);
  }

  protected hold(on: boolean): void {
    this.held = on;
    this.reveal();
  }

  private reveal(): void {
    this.hidden.set(false);
    this.idleChange.emit(false);
    this.hideTimer?.();
    this.hideTimer = scheduleAfter(() => {
      if (this.held) return;
      this.hidden.set(true);
      this.idleChange.emit(true);
    }, HIDE_AFTER_MS);
  }

  private listen(): void {
    let start: { x: number; y: number; at: number } | null = null;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (closestOf(target, 'input, textarea, select, [contenteditable="true"]')) return;
      if (target && this.element.contains(target) && (event.key === 'Enter' || event.key === ' '))
        return;
      const command = commandForKey(event, this.rtl());
      if (!command) {
        this.reveal();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (command === PresentationCommand.Exit && document.fullscreenElement) return;
      this.run(command);
    };
    const onMove = (event: PointerEvent): void => {
      if (event.pointerType !== 'touch') this.reveal();
    };
    const onTouchStart = (event: TouchEvent): void => {
      const touch = event.touches.length === 1 ? event.touches[0] : null;
      start = touch && !this.element.contains(event.target as Node)
        ? { x: touch.clientX, y: touch.clientY, at: event.timeStamp }
        : null;
    };
    const onTouchEnd = (event: TouchEvent): void => {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const moved = {
        dx: touch.clientX - start.x,
        dy: touch.clientY - start.y,
        ms: event.timeStamp - start.at,
      };
      start = null;
      const swipe = commandForSwipe(moved, this.rtl());
      if (swipe) this.run(swipe);
      else if (isTap(moved)) this.toggleBar();
    };
    const onResize = (): void => {
      this.refitTimer?.();
      this.refitTimer = scheduleAfter(() => this.refit.emit(), REFIT_AFTER_MS);
    };
    const onFocusIn = (): void => this.hold(true);
    const onFocusOut = (event: FocusEvent): void => {
      if (!this.element.contains(event.relatedTarget as Node | null)) this.hold(false);
    };
    const capture = { capture: true } as const;
    const passive = { passive: true } as const;
    document.addEventListener('keydown', onKey, capture);
    document.addEventListener('pointermove', onMove, passive);
    document.addEventListener('touchstart', onTouchStart, passive);
    document.addEventListener('touchend', onTouchEnd, passive);
    window.addEventListener('resize', onResize);
    this.element.addEventListener('focusin', onFocusIn);
    this.element.addEventListener('focusout', onFocusOut);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('keydown', onKey, capture);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('resize', onResize);
      this.element.removeEventListener('focusin', onFocusIn);
      this.element.removeEventListener('focusout', onFocusOut);
    });
  }

  private toggleBar(): void {
    if (!this.hidden()) {
      this.hideTimer?.();
      this.hidden.set(true);
      this.idleChange.emit(true);
    } else this.reveal();
  }

  private async keepAwake(): Promise<void> {
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }
}
