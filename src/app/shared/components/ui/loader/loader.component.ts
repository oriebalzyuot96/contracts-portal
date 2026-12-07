import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import type { AnimationItem } from 'lottie-web';
import { AnimationOptions, LottieComponent } from 'ngx-lottie';
import { ASSET_PATHS } from '../../../../core/constants/asset-paths';

/**
 * The product's loading mark: the three sheets of the Digital Contracts logo building up one by
 * one (the Lottie animation), on a soft brand glow, with an optional hint under it. Until the
 * animation is ready, and when motion is reduced, the still logo shows instead.
 */
@Component({
  standalone: true,
  selector: 'loader',
  imports: [LottieComponent],
  templateUrl: './loader.component.html',
  styleUrl: './loader.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dc-loader',
    role: 'status',
    '[class.dc-loader--status]': 'withStatus()',
    '[class.dc-loader--paused]': '!running()',
    '[class.dc-loader--live]': 'live()',
  },
})
export class LoaderComponent {
  /** Adds the hint under the mark when there is one. */
  readonly withStatus = input(false);
  readonly hint = input('');

  readonly options: AnimationOptions = {
    path: ASSET_PATHS.animations.loader,
    loop: true,
    autoplay: false,
  };

  protected readonly running = signal(true);
  protected readonly live = signal(false);
  private animation: AnimationItem | null = null;

  playAnimation(): void {
    this.running.set(true);
    if (!this.reducedMotion()) this.animation?.play();
  }

  stopAnimation(): void {
    this.running.set(false);
    this.animation?.stop();
  }

  protected onAnimationCreated(animation: AnimationItem): void {
    this.animation = animation;
    animation.addEventListener('DOMLoaded', () => this.live.set(true));
    if (this.running() && !this.reducedMotion()) animation.play();
  }

  private reducedMotion(): boolean {
    const motion = document.documentElement.dataset['motion'];
    if (motion === 'reduce') return true;
    return motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
