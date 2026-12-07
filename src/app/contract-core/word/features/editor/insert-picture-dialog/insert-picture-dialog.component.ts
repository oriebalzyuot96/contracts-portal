import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { WrapKind } from '../../../engine/objects';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { Slider } from '../../../shared/ui/slider/slider.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { PICTURE_CANVAS } from './insert-picture-canvas';
import { PictureTab } from '../../../core/enums/picture-tab.enum';
import type { Source, Drag } from './models/insert-picture-dialog.model';
import { Adjust, PictureEdit, Size } from './models/insert-picture.model';
import { AspectPreset } from './enums/aspect-preset.enum';
import { checkPictureFile, cmToPx, cropForAspect, cropPixels, estimateBytes, filterCss, fitToWidth, flipCrop, fractionRatio, isUnchanged, moveCrop, newEdit, orientedSize, outputType, PICTURE_ACCEPT, pictureName, pictureToInsert, presetRatio, pxToCm, rasterSize, resizeCrop, resizeTo, sameAdjust, turnBy, turnCrop, turnedPreset } from './insert-picture.util';
import { DEFAULT_QUALITY, FILTER_PRESETS, MAX_PICTURE_MB } from './constants/insert-picture.constants';
import { FilterPreset } from './enums/filter-preset.enum';
import { PictureFileError } from './enums/picture-file-error.enum';
import { A4_TEXT_WIDTH_PX, ADJUST_RANGE, ADJUST_SLIDERS, HANDLES, MAX_ALT, MAX_CM, MAX_ZOOM, MIN_CM, MIN_ZOOM, PICTURE_FILTERS } from './constants/insert-picture-dialog.constants';
import { aspectOptions, byteSizeLabel, pictureTabs, pictureWrapOptions } from './insert-picture-dialog.options';
import { clampPanOffset, cropAfterKey, imageBoxOf, resultBoxOf } from './insert-picture-geometry';
import { PanOffset } from './models/insert-picture-geometry.model';
import { CropHandle } from '../../../core/enums/crop-handle.enum';
import { CropGesture, PictureSizeSide } from '../../../core/enums/picture-size-side.enum';

/**
 * Word's Insert Picture with an editing step first: crop with aspect presets, zoom and pan, quarter
 * turns and flips, brightness, contrast and saturation, size on the page, output format, alt text
 * and wrapping. "Use as is" inserts the original file; Insert renders the edits on a canvas, and
 * still inserts the original bytes when no edit changes a pixel.
 */
@Component({
  selector: 'dc-wce-insert-picture-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Dialog,
    FileButton,
    IconButton,
    Segmented,
    Slider,
    TextField,
    Textarea,
    TranslatePipe,
  ],
  templateUrl: './insert-picture-dialog.component.html',
  styleUrl: './insert-picture-dialog.component.scss',
})
export class InsertPictureDialog {
  protected readonly Side = PictureSizeSide;
  readonly file = input<File | null>(null);
  /** Where the picture was dropped, in page pixels; a floating picture goes there. */
  readonly at = input<{ x: number; y: number } | null>(null);
  readonly closed = output<void>();

  private readonly commands = inject(EditorCommandsService);
  private readonly canvas = inject(PICTURE_CANVAS);
  private readonly i18n = inject(I18nService);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');

  protected readonly Tab = PictureTab;
  protected readonly accept = PICTURE_ACCEPT;
  protected readonly maxAlt = MAX_ALT;
  protected readonly maxMb = MAX_PICTURE_MB;
  protected readonly handles = HANDLES;
  protected readonly adjustRange = ADJUST_RANGE;
  protected readonly zoomRange = { min: MIN_ZOOM, max: MAX_ZOOM };

  protected readonly source = signal<Source | null>(null);
  protected readonly error = signal<{
    key: TranslationKey;
    params?: Record<string, unknown>;
  } | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly dragOver = signal(false);
  protected readonly tab = signal<PictureTab>(PictureTab.Crop);
  protected readonly edit = signal<PictureEdit>(newEdit());
  protected readonly aspect = signal<AspectPreset>(AspectPreset.Free);
  protected readonly zoom = signal(MIN_ZOOM);
  protected readonly pan = signal({ x: 0, y: 0 });
  /** Size on the page the person typed, in pixels; null fits the picture to the text width. */
  private readonly manualSize = signal<Size | null>(null);
  protected readonly lockRatio = signal(true);
  protected readonly alt = signal('');
  protected readonly wrap = signal<WrapKind>(WrapKind.Inline);
  private drag: Drag | null = null;

  private readonly t = (key: TranslationKey) => this.i18n.t(key);
  protected readonly tabs = pictureTabs(this.t);
  protected readonly aspects = aspectOptions(this.t);
  protected readonly wraps = pictureWrapOptions(this.t);
  protected readonly filters = PICTURE_FILTERS;
  protected readonly sliders = ADJUST_SLIDERS;

  private readonly textWidth = this.commands.textWidthPx() ?? A4_TEXT_WIDTH_PX;
  protected readonly oriented = computed(() => {
    const s = this.source();
    return s ? orientedSize(s.size.w, s.size.h, this.edit().turn) : { w: 1, h: 1 };
  });
  /** The preset's ratio as a ratio of crop fractions, or null for a free crop. */
  private readonly cropRatio = computed(() => {
    const r = presetRatio(this.aspect(), this.oriented());
    return r ? fractionRatio(r, this.oriented()) : null;
  });
  protected readonly cropPx = computed(() => {
    const s = this.source();
    return s ? cropPixels(s.size, this.edit()) : { w: 1, h: 1 };
  });
  protected readonly display = computed<Size>(() => {
    const crop = this.cropPx();
    const manual = this.manualSize();
    if (!manual) return fitToWidth(crop, this.textWidth);
    return this.lockRatio() ? { w: manual.w, h: (manual.w * crop.h) / crop.w } : manual;
  });
  protected readonly displayCm = computed(() => ({
    w: round2(pxToCm(this.display().w)),
    h: round2(pxToCm(this.display().h)),
  }));
  protected readonly displayPx = computed(() => ({
    w: Math.round(this.display().w),
    h: Math.round(this.display().h),
  }));
  protected readonly fitted = computed(() => !this.manualSize());
  protected readonly unchanged = computed(() => isUnchanged(this.edit()));
  protected readonly outType = computed(() => {
    const s = this.source();
    return s ? outputType(s.file.type, s.alpha) : 'image/jpeg';
  });
  protected readonly quality = computed(() =>
    Math.round((this.edit().quality ?? DEFAULT_QUALITY) * 100)
  );
  protected readonly estimate = computed(() => {
    const s = this.source();
    if (!s) return '';
    const bytes = this.unchanged()
      ? s.file.size
      : estimateBytes(
          rasterSize(this.cropPx(), this.display()),
          this.outType(),
          this.edit().quality ?? DEFAULT_QUALITY
        );
    return byteSizeLabel(bytes, (key, n) => this.i18n.t(key, { n }));
  });
  protected readonly filter = computed(() => filterCss(this.edit().adjust));
  protected readonly activeFilter = computed(
    () => this.filters.find(f => sameAdjust(FILTER_PRESETS[f.id], this.edit().adjust))?.id ?? null
  );
  protected readonly percent = (v: number) => Math.round(v * 100);

  /** The picture inside a box of the turned shape: sized as unturned, then flipped and turned about its centre. */
  protected readonly imageBox = computed(() => imageBoxOf(this.edit(), this.oriented()));
  /** The result preview: the turned picture placed so only the crop shows. */
  protected readonly resultBox = computed(() => resultBoxOf(this.edit().crop, this.display()));

  constructor() {
    effect(() => {
      const file = this.file();
      if (file) untracked(() => void this.load(file));
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  // ---- file ----

  protected choose(file: File): void {
    void this.load(file);
  }

  protected onDragOver(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.dragOver.set(true);
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.dragOver.set(false);
    const file = e.dataTransfer?.files[0];
    if (file) void this.load(file);
  }

  private async load(file: File): Promise<void> {
    const problem = checkPictureFile(file);
    if (problem) {
      this.error.set(
        problem === PictureFileError.Type
          ? { key: 'WORD_EDITOR_PICTURE_ERR_TYPE' }
          : { key: 'WORD_EDITOR_PICTURE_ERR_SIZE', params: { mb: MAX_PICTURE_MB } }
      );
      return;
    }
    this.loading.set(true);
    try {
      const bitmap = await this.canvas.decode(file);
      this.release();
      const alpha =
        file.type !== 'image/jpeg' && file.type !== 'image/bmp' && this.canvas.hasAlpha(bitmap);
      this.source.set({
        file,
        url: URL.createObjectURL(file),
        bitmap,
        size: { w: bitmap.width, h: bitmap.height },
        alpha,
      });
      this.error.set(null);
      this.startOver();
    } catch {
      this.error.set({ key: 'WORD_EDITOR_PICTURE_ERR_READ' });
    } finally {
      this.loading.set(false);
    }
  }

  private release(): void {
    const s = this.source();
    if (!s) return;
    s.bitmap.close();
    URL.revokeObjectURL(s.url);
  }

  protected startOver(): void {
    this.edit.set(newEdit());
    this.aspect.set(AspectPreset.Free);
    this.zoom.set(MIN_ZOOM);
    this.pan.set({ x: 0, y: 0 });
    this.manualSize.set(null);
    this.lockRatio.set(true);
  }

  // ---- crop ----

  protected pickAspect(preset: AspectPreset): void {
    this.aspect.set(preset);
    const crop = cropForAspect(this.oriented(), presetRatio(preset, this.oriented()));
    this.patch({ crop });
  }

  protected resetCrop(): void {
    this.aspect.set(AspectPreset.Free);
    this.zoom.set(MIN_ZOOM);
    this.pan.set({ x: 0, y: 0 });
    this.patch({ crop: cropForAspect(this.oriented(), null) });
  }

  protected setZoom(value: number): void {
    this.zoom.set(value);
    this.pan.update(p => this.clampPan(p));
  }

  protected onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || !this.source()) return;
    const target = e.target as HTMLElement;
    const handle = target.closest<HTMLElement>('[data-handle]')?.dataset['handle'] as
      | CropHandle
      | undefined;
    const mode =
      handle ??
      (target.closest('.wce-crop-box')
        ? CropGesture.Move
        : this.zoom() > MIN_ZOOM
          ? CropGesture.Pan
          : null);
    const frame = this.frame()?.nativeElement.getBoundingClientRect();
    if (!mode || !frame) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.drag = {
      mode,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      crop: this.edit().crop,
      pan: this.pan(),
      frame,
    };
  }

  protected onPointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const dxPx = e.clientX - d.x;
    const dyPx = e.clientY - d.y;
    if (d.mode === CropGesture.Pan) {
      this.pan.set(this.clampPan({ x: d.pan.x + dxPx, y: d.pan.y + dyPx }));
      return;
    }
    const dx = dxPx / Math.max(1, d.frame.width);
    const dy = dyPx / Math.max(1, d.frame.height);
    const crop =
      d.mode === CropGesture.Move
        ? moveCrop(d.crop, dx, dy)
        : resizeCrop(d.crop, d.mode, dx, dy, this.cropRatio());
    this.patch({ crop });
  }

  protected onPointerUp(e: PointerEvent): void {
    if (this.drag?.id === e.pointerId) this.drag = null;
  }

  /** Arrow keys move the crop; with Shift they move its end and bottom edges. The stage is always left to right. */
  protected onCropKey(e: KeyboardEvent): void {
    const crop = cropAfterKey(e, this.edit().crop, this.cropRatio());
    if (!crop) return;
    e.preventDefault();
    this.patch({ crop });
  }

  private clampPan(p: PanOffset): PanOffset {
    const stage = this.stage()?.nativeElement.getBoundingClientRect() ?? null;
    return clampPanOffset(p, stage, this.oriented(), this.zoom());
  }

  // ---- turn, flip, adjust ----

  protected turn(dir: 1 | -1): void {
    const e = this.edit();
    // A quarter turn after a single flip equals the turn followed by the other flip.
    const swap = e.flipH !== e.flipV;
    this.aspect.update(turnedPreset);
    this.patch({
      turn: turnBy(e.turn, dir),
      crop: turnCrop(e.crop, dir),
      flipH: swap ? e.flipV : e.flipH,
      flipV: swap ? e.flipH : e.flipV,
    });
    this.pan.set({ x: 0, y: 0 });
  }

  protected flip(horizontal: boolean): void {
    const e = this.edit();
    this.patch(
      horizontal
        ? { flipH: !e.flipH, crop: flipCrop(e.crop, true) }
        : { flipV: !e.flipV, crop: flipCrop(e.crop, false) }
    );
  }

  protected setAdjust(key: keyof Adjust, percent: number): void {
    this.patch({ adjust: { ...this.edit().adjust, [key]: percent / 100 } });
  }

  protected pickFilter(id: FilterPreset): void {
    this.patch({ adjust: { ...FILTER_PRESETS[id] } });
  }

  protected setQuality(percent: number): void {
    this.patch({ quality: percent / 100 });
  }

  private patch(change: Partial<PictureEdit>): void {
    this.edit.update(e => ({ ...e, ...change }));
  }

  // ---- size ----

  protected setSide(side: PictureSizeSide, text: string): void {
    const cm = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(cm)) return;
    const px = cmToPx(Math.max(MIN_CM, Math.min(MAX_CM, cm)));
    const crop = this.cropPx();
    this.manualSize.set(
      resizeTo(this.display(), side, px, this.lockRatio() ? crop.w / crop.h : null)
    );
  }

  protected toggleLock(): void {
    this.manualSize.set(this.manualSize() ? { ...this.display() } : null);
    this.lockRatio.update(v => !v);
  }

  protected fitWidth(): void {
    this.manualSize.set(null);
    this.lockRatio.set(true);
  }

  // ---- insert ----

  protected async insert(asIs: boolean): Promise<void> {
    const s = this.source();
    if (!s || this.busy()) return;
    this.busy.set(true);
    try {
      const edit = asIs ? newEdit() : this.edit();
      const size = asIs ? fitToWidth(s.size, this.textWidth) : this.display();
      const type = this.outType();
      const blob = await pictureToInsert(s.file, edit, () =>
        this.canvas.render(s.bitmap, edit, rasterSize(cropPixels(s.size, edit), size), type)
      );
      const name = pictureName(s.file.name, blob === s.file ? s.file.type : type);
      const inserted = await this.commands.insertImage(blob, {
        name,
        size,
        alt: this.alt().trim(),
        wrap: this.wrap(),
        at: this.at(),
      });
      if (inserted) this.closed.emit();
    } catch {
      this.error.set({ key: 'WORD_EDITOR_PICTURE_ERR_RENDER' });
    } finally {
      this.busy.set(false);
    }
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
