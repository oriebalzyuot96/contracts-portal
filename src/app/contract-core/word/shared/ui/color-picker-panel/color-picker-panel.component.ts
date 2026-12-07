import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { StorageService } from '../../../core/services/storage/storage.service';
import { scheduleAfterRender } from '../../../core/utils/render-schedule.util';
import {
  clamp,
  contrastInk,
  ContrastInk,
  Hsv,
  hsvToHex,
  hsvToRgb,
  hueGradient,
  isHexInput,
  normalizeHex,
  parseColor,
  rgbaToHex,
  rgbToHsv,
  sameColor,
} from '../../../core/utils/color.util';
import { Icon } from '../icon/icon.component';
import { PALETTE_COLUMNS, STANDARD_COLORS, themeGrid } from './color-palette';
import {
  Cell,
  ColorEmptyOption,
  ColorEmptyOptionRef,
  EyeDropperCtor,
  PaletteSwatch,
  RGB_CHANNELS,
  Section,
} from './color-picker-panel.types';
import { pushRecentColor, readRecentColors } from './recent-colors';
import { RgbChannelId } from '../../../core/enums/rgb-channel.enum';

const SMALL_STEP = 0.01;
const LARGE_STEP = 0.1;
let nextId = 0;

/**
 * Word's colour menu: an Automatic or No colour entry, the theme colours with their tints and
 * shades, the standard colours, the user's recent colours, and "More colours" with a
 * saturation/brightness square, a hue slider, optional opacity, hex and RGB fields and the
 * browser's eyedropper. Picking a swatch emits at once; the custom colour emits on Apply.
 * `picked` carries #rrggbb (#rrggbbaa when `alpha` is on and the colour is see-through), or ''
 * for the empty entry.
 */
@Component({
  selector: 'dc-wce-color-picker-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  host: { class: 'wce-cp', role: 'group', '[attr.aria-label]': 'label()' },
  templateUrl: './color-picker-panel.component.html',
  styleUrl: './color-picker-panel.component.scss',
})
export class ColorPickerPanel {
  /** The colour in use now, as #rrggbb; '' (or anything that is not a hex colour) means none or automatic. */
  readonly value = input('');
  readonly label = input.required<string>();
  readonly empty = input<ColorEmptyOptionRef | null>(null);
  /** The property can be see-through, so the custom section offers opacity. */
  readonly alpha = input(false);
  readonly picked = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly translate = inject(TranslateService);
  private readonly storage = inject(StorageService, { optional: true });
  private readonly session = inject(EditorSessionService, { optional: true });
  private readonly user = this.session?.author() ?? '';

  protected readonly id = `wce-cp-${nextId++}`;
  protected readonly Empty = ColorEmptyOption;
  protected readonly Ink = ContrastInk;
  protected readonly hueTrack = hueGradient();
  protected readonly channels = RGB_CHANNELS;
  protected readonly eyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  protected readonly recent = signal(readRecentColors(this.storage, this.user));
  protected readonly customOpen = signal(false);
  protected readonly hsv = signal<Hsv>({ h: 0, s: 0, v: 0 });
  protected readonly opacity = signal(1);
  protected readonly hexDraft = signal('');
  protected readonly hexInvalid = signal(false);
  /** The grid cell holding the tab stop. */
  protected readonly active = linkedSignal<string, { row: number; col: number }>({
    source: this.value,
    computation: (value, previous) => {
      const at = untracked(this.grid)
        .flat()
        .find(c => sameColor(c.hex, value));
      return at ? { row: at.row, col: at.col } : (previous?.value ?? { row: 0, col: 0 });
    },
  });

  private readonly theme = themeGrid(this.session?.doc?.themeColors);
  private readonly fixed = new Set([...this.theme.flat(), ...STANDARD_COLORS].map(s => s.hex));

  protected readonly sections = computed<Section[]>(() => {
    const out: Section[] = [];
    let row = 0;
    const toRows = (list: PaletteSwatch[][]) =>
      list.map(swatches => {
        const cells = swatches.map((s, col) => ({ hex: s.hex, name: this.nameOf(s), row, col, ink: contrastInk(s.hex) }));
        row++;
        return cells;
      });
    out.push({
      id: `${this.id}-theme`,
      key: 'theme',
      titleKey: 'WORD_EDITOR_COLOR_THEME_COLORS',
      rows: toRows(this.theme),
    });
    out.push({
      id: `${this.id}-standard`,
      key: 'standard',
      titleKey: 'WORD_EDITOR_COLOR_STANDARD_COLORS',
      rows: toRows([[...STANDARD_COLORS]]),
    });
    const recent = this.recent();
    if (recent.length)
      out.push({
        id: `${this.id}-recent`,
        key: 'recent',
        titleKey: 'WORD_EDITOR_COLOR_RECENT_COLORS',
        rows: toRows([recent.map(hex => ({ hex, nameKey: hex.toUpperCase() }))]),
      });
    return out;
  });
  private readonly grid = computed(() => this.sections().flatMap(s => s.rows));

  protected readonly isEmpty = computed(() => !parseColor(this.value()));
  protected readonly currentHex = computed(() => normalizeHex(this.value()));
  protected readonly draftHex = computed(() => hsvToHex(this.hsv()));
  protected readonly draftColor = computed(() =>
    this.alpha() ? rgbaToHex({ ...hsvToRgb(this.hsv()), a: this.opacity() }) : this.draftHex()
  );
  protected readonly rgb = computed(() => {
    const c = hsvToRgb(this.hsv());
    return { r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) };
  });
  protected readonly hueHex = computed(() => hsvToHex({ h: this.hsv().h, s: 1, v: 1 }));
  protected readonly thumbInk = computed(() => contrastInk(this.draftHex()));
  protected readonly satPct = computed(() => Math.round(this.hsv().s * 100));
  protected readonly valPct = computed(() => Math.round(this.hsv().v * 100));
  protected readonly hueDeg = computed(() => Math.round(this.hsv().h));
  protected readonly opacityPct = computed(() => Math.round(this.opacity() * 100));

  constructor() {
    scheduleAfterRender(this.injector, () => this.focusInitial());
  }


  protected inkOf(hex: string): ContrastInk {
    return contrastInk(hex);
  }

  private readonly selected = computed(() => {
    const value = this.value();
    return new Set(
      this.grid()
        .flat()
        .filter(c => sameColor(c.hex, value))
        .map(c => c.hex)
    );
  });

  protected isSelected(hex: string): boolean {
    return this.selected().has(hex);
  }

  protected tabStop(c: Cell): number {
    const a = this.active();
    return a.row === c.row && a.col === c.col ? 0 : -1;
  }

  protected pick(hex: string): void {
    const clean = parseColor(hex);
    if (!clean) return;
    const out = this.alpha() ? rgbaToHex(clean) : rgbaToHex({ ...clean, a: 1 });
    if (!this.fixed.has(out)) this.recent.set(pushRecentColor(this.storage, this.user, out));
    this.picked.emit(out);
  }

  protected pickEmpty(): void {
    this.picked.emit('');
  }

  protected onGridKey(e: KeyboardEvent, c: Cell): void {
    const rows = this.grid();
    const rtl = getComputedStyle(this.host.nativeElement).direction === 'rtl';
    let { row, col } = c;
    switch (e.key) {
      case 'ArrowRight':
        col += rtl ? -1 : 1;
        break;
      case 'ArrowLeft':
        col += rtl ? 1 : -1;
        break;
      case 'ArrowDown':
        row += 1;
        break;
      case 'ArrowUp':
        row -= 1;
        break;
      case 'Home':
        col = 0;
        break;
      case 'End':
        col = PALETTE_COLUMNS - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    row = clamp(row, 0, rows.length - 1);
    col = clamp(col, 0, rows[row].length - 1);
    this.active.set({ row, col });
    this.cellEl(row, col)?.focus();
  }

  protected toggleCustom(): void {
    if (this.customOpen()) {
      this.customOpen.set(false);
      return;
    }
    this.startDraft();
    this.customOpen.set(true);
    scheduleAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>('.wce-cp-pad')?.focus()
    );
  }

  protected cancelCustom(): void {
    this.customOpen.set(false);
    this.host.nativeElement.querySelector<HTMLElement>('.wce-cp-more')?.focus();
  }

  protected apply(): void {
    this.pick(this.draftColor());
  }

  /** Enter anywhere in the custom section applies the colour being built. */
  protected onCustomKey(e: KeyboardEvent): void {
    if (e.key !== 'Enter' || e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (
      e.target instanceof HTMLInputElement &&
      e.target.classList.contains('wce-cp-hex') &&
      !this.commitHex()
    )
      return;
    this.apply();
  }

  // ---- saturation / brightness square ----

  protected onPadDown(e: PointerEvent): void {
    this.drag(e, (x, y) => this.setHsv({ ...this.hsv(), s: x, v: 1 - y }));
  }

  protected onPadKey(e: KeyboardEvent): void {
    const step = e.shiftKey ? LARGE_STEP : SMALL_STEP;
    const { s, v } = this.hsv();
    const next: Record<string, [number, number]> = {
      ArrowRight: [s + step, v],
      ArrowLeft: [s - step, v],
      ArrowUp: [s, v + step],
      ArrowDown: [s, v - step],
      PageUp: [s, v + LARGE_STEP],
      PageDown: [s, v - LARGE_STEP],
      Home: [0, v],
      End: [1, v],
    };
    if (!Object.hasOwn(next, e.key)) return;
    e.preventDefault();
    const [ns, nv] = next[e.key];
    this.setHsv({ ...this.hsv(), s: ns, v: nv });
  }

  // ---- hue and opacity sliders ----

  protected onHueDown(e: PointerEvent): void {
    this.drag(e, x => this.setHsv({ ...this.hsv(), h: x * 360 }));
  }

  protected onHueKey(e: KeyboardEvent): void {
    const h = this.sliderKey(e, this.hsv().h, 360, 1, 10);
    if (h !== null) this.setHsv({ ...this.hsv(), h });
  }

  protected onAlphaDown(e: PointerEvent): void {
    this.drag(e, x => this.opacity.set(Math.round(x * 100) / 100));
  }

  protected onAlphaKey(e: KeyboardEvent): void {
    const a = this.sliderKey(e, this.opacity(), 1, SMALL_STEP, LARGE_STEP);
    if (a !== null) this.opacity.set(Math.round(a * 100) / 100);
  }

  // ---- hex, RGB, eyedropper ----

  protected onHexInput(e: Event): void {
    const raw = (e.target as HTMLInputElement).value.trim();
    this.hexDraft.set(raw);
    if (isHexInput(raw)) {
      this.hexInvalid.set(false);
      this.setFromHex(raw, false);
    }
  }

  /** Validates the hex field when it is left or confirmed; returns whether it holds a colour. */
  protected commitHex(): boolean {
    const ok = isHexInput(this.hexDraft());
    this.hexInvalid.set(!ok);
    if (ok) this.hexDraft.set(this.draftHex().toUpperCase());
    return ok;
  }

  protected onRgbInput(channel: RgbChannelId, e: Event): void {
    const n = Number((e.target as HTMLInputElement).value);
    if (!Number.isFinite(n) || (e.target as HTMLInputElement).value === '') return;
    const next = { ...this.rgb(), [channel]: clamp(Math.round(n), 0, 255) };
    this.setHsv(this.keepHue(rgbToHsv(next)));
  }

  protected async useEyeDropper(): Promise<void> {
    const Ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    if (!Ctor) return;
    try {
      const { sRGBHex } = await new Ctor().open();
      this.setFromHex(sRGBHex, true);
    } catch {
      // The person pressed Escape: the eyedropper rejects and the colour stays as it was.
    }
  }

  private nameOf(s: PaletteSwatch): string {
    if (s.nameKey.startsWith('#')) return s.nameKey;
    const name = this.translate.instant(s.nameKey, s.nameParams);
    if (!s.shadeKey) return name;
    return this.translate.instant('WORD_EDITOR_COLOR_SHADE_NAME', {
      name,
      shade: this.translate.instant(s.shadeKey, { n: s.shadePercent }),
    });
  }

  private cellEl(row: number, col: number): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      `[data-row="${row}"][data-col="${col}"]`
    );
  }

  private focusInitial(): void {
    const empty =
      this.empty() && this.isEmpty()
        ? this.host.nativeElement.querySelector<HTMLElement>('.wce-cp-empty')
        : null;
    const el =
      empty ??
      this.cellEl(this.active().row, this.active().col) ??
      this.host.nativeElement.querySelector<HTMLElement>('button');
    el?.focus({ preventScroll: true });
  }

  private startDraft(): void {
    const c = parseColor(this.value()) ?? parseColor(this.theme[0][4].hex)!;
    this.hsv.set(rgbToHsv(c));
    this.opacity.set(this.alpha() ? c.a : 1);
    this.hexDraft.set(rgbaToHex({ ...c, a: 1 }).toUpperCase());
    this.hexInvalid.set(false);
  }

  private setHsv(next: Hsv): void {
    this.hsv.set({ h: clamp(next.h, 0, 360), s: clamp(next.s, 0, 1), v: clamp(next.v, 0, 1) });
    this.hexDraft.set(this.draftHex().toUpperCase());
    this.hexInvalid.set(false);
  }

  private setFromHex(hex: string, updateField: boolean): void {
    const c = parseColor(hex);
    if (!c) return;
    const draft = this.hexDraft();
    this.setHsv(this.keepHue(rgbToHsv(c)));
    if (!updateField) this.hexDraft.set(draft);
  }

  /** Greys and black carry no hue; keep the slider where it was instead of jumping to red. */
  private keepHue(next: Hsv): Hsv {
    return next.s === 0 || next.v === 0 ? { ...next, h: this.hsv().h } : next;
  }

  /** Arrow, Page and Home/End keys on a 0..max slider; null for other keys. */
  private sliderKey(
    e: KeyboardEvent,
    now: number,
    max: number,
    small: number,
    large: number
  ): number | null {
    const step = e.shiftKey ? large : small;
    const map: Record<string, number> = {
      ArrowRight: now + step,
      ArrowUp: now + step,
      ArrowLeft: now - step,
      ArrowDown: now - step,
      PageUp: now + large,
      PageDown: now - large,
      Home: 0,
      End: max,
    };
    if (!Object.hasOwn(map, e.key)) return null;
    e.preventDefault();
    return clamp(map[e.key], 0, max);
  }

  /** Follows a pointer over a track or square (left to right in every language) as fractions of its box. */
  private drag(e: PointerEvent, apply: (x: number, y: number) => void): void {
    const el = e.currentTarget;
    if (!(el instanceof HTMLElement)) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    const at = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      apply(
        clamp((ev.clientX - r.left) / r.width, 0, 1),
        clamp((ev.clientY - r.top) / r.height, 0, 1)
      );
    };
    at(e);
    el.setPointerCapture?.(e.pointerId);
    const up = () => {
      el.removeEventListener('pointermove', at);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', at);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
}
