import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  NgZone,
  input,
  signal,
} from '@angular/core';
import { AppearanceService } from '../../../core/services/appearance/appearance.service';
import { Cancel, scheduleFrame } from '../../../core/utils/schedule.util';
import type { SceneColours, SheetsScene } from './models/look-scene.three.model';
import { LookSceneState } from '../../../core/enums/look-scene-state.enum';
import { SCENE_MAX_DPR } from './constants/look-scene.constants';

/**
 * The Advanced design's backdrop for the empty and opening states: floating document sheets in
 * three.js, loaded only when it is first shown. It pauses while the tab is hidden or the scene is
 * off-screen and frees the GPU when it goes. Without WebGL, or under reduced motion, it shows a
 * still CSS illustration instead.
 */
@Component({
  selector: 'dc-wce-look-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './look-scene.component.html',
  styleUrl: './look-scene.component.scss',
  host: {
    'aria-hidden': 'true',
    '[attr.data-state]': 'state()',
    '(document:visibilitychange)': 'resume()',
  },
})
export class LookScene {
  protected readonly State = LookSceneState;
  /** Opening a file: the sheets turn faster. */
  readonly busy = input(false);
  protected readonly state = signal<LookSceneState>(LookSceneState.Idle);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly appearance = inject(AppearanceService);
  private readonly zone = inject(NgZone);
  private scene: SheetsScene | null = null;
  private cancelFrame: Cancel | null = null;
  private onScreen = true;
  private destroyed = false;
  private readonly stops: (() => void)[] = [];

  constructor() {
    // Frames are drawn outside zone.js, so the scene never runs change detection.
    afterNextRender(() => this.zone.runOutsideAngular(() => void this.start()));
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** The three.js scene module, imported on first use so three stays out of the editor's bundle. */
  protected loadScene(): Promise<typeof import('./look-scene.three')> {
    return import('./look-scene.three');
  }

  private async start(): Promise<void> {
    if (!this.appearance.advanced()) return;
    if (this.appearance.reducedMotion() || !webglAvailable()) {
      this.state.set(LookSceneState.Still);
      return;
    }
    const canvas = this.host.querySelector('canvas');
    if (!canvas) return;
    let made: SheetsScene;
    try {
      const { createSheetsScene } = await this.loadScene();
      if (this.destroyed) return;
      made = createSheetsScene(
        canvas,
        this.colours(),
        Math.min(window.devicePixelRatio || 1, SCENE_MAX_DPR)
      );
    } catch {
      this.state.set(LookSceneState.Still);
      return;
    }
    this.scene = made;
    this.state.set(LookSceneState.Live);
    this.watch(canvas);
    this.resume();
  }

  private watch(canvas: HTMLCanvasElement): void {
    const fit = () => this.scene?.resize(canvas.clientWidth, canvas.clientHeight);
    fit();
    if (typeof ResizeObserver === 'function') {
      const sizes = new ResizeObserver(fit);
      sizes.observe(canvas);
      this.stops.push(() => sizes.disconnect());
    }
    if (typeof IntersectionObserver === 'function') {
      const seen = new IntersectionObserver(([entry]) => {
        this.onScreen = entry.isIntersecting;
        this.resume();
      });
      seen.observe(this.host);
      this.stops.push(() => seen.disconnect());
    }
  }

  /** Whether frames are being drawn right now. */
  get running(): boolean {
    return this.cancelFrame !== null;
  }

  protected resume(): void {
    const play = !!this.scene && this.onScreen && !document.hidden;
    if (!play) {
      this.cancelFrames();
      return;
    }
    if (this.cancelFrame) return;
    const tick = (ms: number) => {
      this.scene?.render(ms / 1000, this.busy());
      this.cancelFrame = scheduleFrame(tick);
    };
    this.cancelFrame = this.zone.runOutsideAngular(() => scheduleFrame(tick));
  }

  private cancelFrames(): void {
    this.cancelFrame?.();
    this.cancelFrame = null;
  }

  private stop(): void {
    this.destroyed = true;
    this.cancelFrames();
    this.stops.splice(0).forEach(s => s());
    this.scene?.dispose();
    this.scene = null;
  }

  /** The editor's colour tokens, resolved by the browser to plain rgb() so three.js can read any CSS colour syntax. */
  private colours(): SceneColours {
    const style = getComputedStyle(this.host);
    const read = (name: string) => toRgb(style.getPropertyValue(name).trim());
    return {
      accent: read('--wce-accent'),
      accent2: read('--wce-accent-2'),
      paper: read('--wce-paper'),
      ink: read('--wce-paper-ink'),
      line: read('--wce-line-strong'),
    };
  }
}

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    // Browsers keep only a few live WebGL contexts, so the probe gives its own back at once.
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** Any CSS colour (hex, color-mix, oklab) as `rgb(r, g, b)`, by painting one pixel. */
function toRgb(css: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g || !css) return 'rgb(128, 128, 128)';
  g.fillStyle = css;
  g.fillRect(0, 0, 1, 1);
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${gr}, ${b})`;
}
