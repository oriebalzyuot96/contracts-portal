import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ObjectRef } from '../../../engine/editor';
import { ShapeLook } from '../../../engine/objects';
import { FillStyle, simpleGradient } from '../../../engine/shape-fill';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { ARROW_CHOICES, DASH_CHOICES, FILL_KIND_CHOICES, PATTERN_CHOICES } from './constants/shape-dialog.constants';
import { ChoiceOptions } from './types/shape-dialog.types';
import { cmToPx, pxToCm } from './shape-dialog.types';
import { ObjectGeometry } from './models/shape-dialog.model';

const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT_FILL = '#DCEFEB';
const DEFAULT_LINE = '#0F6B5C';
const MAX_LINE_PT = 20;

/** The colour a colour well can show: the shape's own when it is #RRGGBB, else a default. */
const well = (css: string | null | undefined, fallback: string) => (css && HEX.test(css) ? css.toUpperCase() : fallback);
const ptOf = (px: number) => Math.round(px * 0.75 * 4) / 4;

/**
 * Word's Format Shape for what contracts need: the fill colour or none, and the outline colour or
 * none with its width in points. A picture fill shows as "picture" until a colour replaces it.
 */
@Component({
  selector: 'dc-wce-shape-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './shape-dialog.component.html',
  styleUrl: './shape-dialog.component.scss',
})
export class ShapeDialog {
  readonly shape = input.required<ObjectRef>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);

  private readonly info = computed(() => this.session.editor?.objectInfo(this.shape())?.shape ?? null);
  protected readonly picture = computed(() => !!this.info()?.picture);
  protected readonly filled = linkedSignal(() => this.picture() || !!this.info()?.fill);
  protected readonly fill = linkedSignal(() => well(this.info()?.fill, DEFAULT_FILL));
  protected readonly fillKind = linkedSignal<string>(() => this.info()?.fillStyle?.kind ?? 'solid');
  protected readonly gradFrom = linkedSignal(() => well(this.gradient()?.stops[0].color, DEFAULT_FILL));
  protected readonly gradTo = linkedSignal(() => well(this.gradient()?.stops.at(-1)?.color, DEFAULT_LINE));
  protected readonly gradAngle = linkedSignal(() => this.gradient()?.angle ?? 90);
  protected readonly gradRadial = linkedSignal(() => this.gradient()?.radial ?? false);
  protected readonly pattern = linkedSignal(() => this.pattern0()?.preset ?? 'ltUpDiag');
  protected readonly pattFg = linkedSignal(() => well(this.pattern0()?.fg, DEFAULT_LINE));
  protected readonly pattBg = linkedSignal(() => well(this.pattern0()?.bg, '#FFFFFF'));
  private readonly gradient = computed(() => { const f = this.info()?.fillStyle; return f?.kind === 'gradient' ? f : null; });
  private readonly pattern0 = computed(() => { const f = this.info()?.fillStyle; return f?.kind === 'pattern' ? f : null; });
  protected readonly styled = computed(() => this.filled() && !this.picture() && this.fillKind() !== 'solid');
  protected readonly outlined = linkedSignal(() => !!this.info()?.stroke);
  protected readonly line = linkedSignal(() => well(this.info()?.stroke, DEFAULT_LINE));
  protected readonly width = linkedSignal(() => ptOf(this.info()?.strokeWidth ?? 1));
  protected readonly maxWidth = MAX_LINE_PT;
  private readonly i18n = inject(I18nService);
  protected readonly dashOptions: ChoiceOptions = DASH_CHOICES.map(c => ({ value: c.value, label: this.i18n.t(c.key as never), testId: 'shape-dash-' + c.value }));
  protected readonly arrowOptions: ChoiceOptions = ARROW_CHOICES.map(c => ({ value: c.value, label: this.i18n.t(c.key as never), testId: 'shape-arrow-' + c.value }));
  protected readonly fillKinds: ChoiceOptions = FILL_KIND_CHOICES.map(c => ({ value: c.value, label: this.i18n.t(c.key as never), testId: 'shape-fill-kind-' + c.value }));
  protected readonly patternOptions: ChoiceOptions = PATTERN_CHOICES.map(c => ({ value: c.value, label: this.i18n.t(c.key as never), testId: 'shape-pattern-' + c.value }));
  protected readonly dash = linkedSignal(() => this.info()?.dash ?? 'solid');
  protected readonly head = linkedSignal(() => this.info()?.head ?? 'none');
  protected readonly tail = linkedSignal(() => this.info()?.tail ?? 'none');
  protected readonly transparency = linkedSignal(() => Math.round((1 - (this.info()?.alpha ?? 1)) * 100));
  protected readonly shadow = linkedSignal(() => !!this.info()?.shadow);

  private readonly object = computed(() => this.session.editor?.objectInfo(this.shape()) ?? null);
  private readonly page = computed(() => this.session.view?.objects.box(this.shape()) ?? null);
  protected readonly floating = computed(() => this.object()?.kind === 'anchor' && !!this.page());
  protected readonly turnable = computed(() => !!this.object()?.turnable);
  protected readonly widthCm = linkedSignal(() => pxToCm(this.object()?.widthPx ?? 0));
  protected readonly heightCm = linkedSignal(() => pxToCm(this.object()?.heightPx ?? 0));
  protected readonly angle = linkedSignal(() => Math.round(this.object()?.xf.rot ?? 0));
  protected readonly xCm = linkedSignal(() => pxToCm(this.page()?.x ?? 0));
  protected readonly yCm = linkedSignal(() => pxToCm(this.page()?.y ?? 0));

  protected setNumber(target: 'widthCm' | 'heightCm' | 'angle' | 'xCm' | 'yCm' | 'transparency' | 'gradAngle', text: string, min: number, max: number): void {
    const n = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(n)) this[target].set(Math.max(min, Math.min(max, n)));
  }

  protected setWidth(text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(n)) this.width.set(Math.max(0.25, Math.min(MAX_LINE_PT, n)));
  }

  protected apply(): void {
    const before = this.info();
    if (before) {
      const look: ShapeLook = {};
      const style = this.styledFill();
      const keepPicture = this.picture() && this.filled() && this.fill() === well(before.fill, DEFAULT_FILL);
      const fill = this.filled() ? this.fill() : null;
      if (style) {
        const was = before.fillStyle?.kind === 'gradient' ? simpleGradient(before.fillStyle.angle, well(before.fillStyle.stops[0].color, DEFAULT_FILL), well(before.fillStyle.stops.at(-1)?.color, DEFAULT_LINE), before.fillStyle.radial) : before.fillStyle;
        if (JSON.stringify(was) !== JSON.stringify(style)) look.fillStyle = style;
      } else if (!keepPicture && (before.fillStyle ? this.filled() : false)) look.fill = fill;
      else if (!keepPicture && (this.picture() || fill !== (before.fill ? well(before.fill, DEFAULT_FILL) : null))) look.fill = fill;
      const line = this.outlined() ? this.line() : null;
      if (line !== (before.stroke ? well(before.stroke, DEFAULT_LINE) : null)) look.line = line;
      if (this.outlined() && this.width() !== ptOf(before.strokeWidth)) look.lineWidthPt = this.width();
      if (this.dash() !== (before.dash ?? 'solid')) look.dash = this.dash();
      if (this.head() !== (before.head ?? 'none')) look.head = this.head();
      if (this.tail() !== (before.tail ?? 'none')) look.tail = this.tail();
      if (this.filled() && !this.picture() && this.transparency() !== Math.round((1 - (before.alpha ?? 1)) * 100))
        look.alpha = 1 - this.transparency() / 100;
      if (this.shadow() !== !!before.shadow) look.shadow = this.shadow();
      if (Object.keys(look).length) this.commands.applyShapeLook(this.shape(), look);
      this.applyGeometry();
    }
    this.closed.emit();
  }

  private styledFill(): FillStyle | null {
    if (!this.styled()) return null;
    if (this.fillKind() === 'gradient') return simpleGradient(this.gradAngle(), this.gradFrom(), this.gradTo(), this.gradRadial());
    return { kind: 'pattern', preset: this.pattern(), fg: this.pattFg(), bg: this.pattBg() };
  }

  private applyGeometry(): void {
    const o = this.object();
    if (!o) return;
    const g: ObjectGeometry = {};
    if (Math.abs(this.widthCm() - pxToCm(o.widthPx)) > 0.005 || Math.abs(this.heightCm() - pxToCm(o.heightPx)) > 0.005) {
      g.w = cmToPx(Math.max(0.1, this.widthCm()));
      g.h = cmToPx(Math.max(0.1, this.heightCm()));
    }
    if (this.turnable() && this.angle() !== Math.round(o.xf.rot)) g.rot = this.angle();
    const at = this.page();
    if (this.floating() && at && (Math.abs(this.xCm() - pxToCm(at.x)) > 0.005 || Math.abs(this.yCm() - pxToCm(at.y)) > 0.005)) {
      g.x = cmToPx(this.xCm());
      g.y = cmToPx(this.yCm());
    }
    if (Object.keys(g).length) this.commands.applyObjectGeometry(this.shape(), g);
  }
}
