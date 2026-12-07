import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { pageBackgroundCss, type PageFill } from '../../../engine/page-fill';
import { GRADIENT_PRESETS, PATTERN_PRESETS, patternPng, patternSvgUrl, type GradientPreset, type PatternPreset } from '../../../engine/page-fill-presets';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { FILL_GRADIENT_KEYS, FILL_TAB_KEYS } from './constants/fill-effects.constants';
import type { EffectTab } from './types/fill-effects.types';
const hex = (c: string) => c.replace('#', '').toUpperCase();
const WHITE = 'FFFFFF';
const DEFAULT_SECOND = '5B9BD5';
const BLACK = '000000';

/**
 * Design > Page Color > Fill Effects: a two-colour or ready gradient, one of Word's patterns in
 * two colours, or a picture, previewed on a page and applied to the page background in one step.
 */
@Component({
  selector: 'dc-wce-fill-effects-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, FileButton, Segmented, TextField, TranslatePipe],
  templateUrl: './fill-effects-dialog.component.html',
  styleUrl: './design-dialogs.scss',
})
export class FillEffectsDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly start = this.session.doc?.pageFill ?? null;

  protected readonly tabs: SegmentOption<EffectTab>[] = (['gradient', 'pattern', 'picture'] as const).map(tab => ({
    value: tab,
    label: this.i18n.t(FILL_TAB_KEYS[tab]),
    testId: 'fill-tab-' + tab,
  }));
  protected readonly tab = signal<EffectTab>(this.start?.kind === 'picture' ? 'picture' : this.start?.kind === 'pattern' ? 'pattern' : 'gradient');
  protected readonly color = signal(this.session.doc?.pageColor ?? WHITE);
  protected readonly color2 = signal(this.start && this.start.kind !== 'picture' ? this.start.color2 : DEFAULT_SECOND);
  protected readonly angle = signal(this.start?.kind === 'gradient' ? this.start.angle : 90);
  protected readonly preset = signal<GradientPreset | null>(GRADIENT_PRESETS.find(p => this.start?.kind === 'gradient' && p.stops.map(hex).join() === this.start.stops?.join()) ?? null);
  protected readonly pattern = signal<PatternPreset>(PATTERN_PRESETS.find(p => this.start?.kind === 'pattern' && p.id === this.start.pattern) ?? PATTERN_PRESETS[3]);
  protected readonly patternFore = signal(this.start?.kind === 'pattern' ? (this.session.doc?.pageColor ?? BLACK) : BLACK);
  protected readonly picture = signal<{ relId: string; src: string } | null>(this.start?.kind === 'picture' ? { relId: this.start.relId, src: this.start.src } : null);
  protected readonly tile = signal(this.start?.kind === 'picture' ? this.start.tile : false);
  private readonly patternRels = new Map<string, { relId: string; src: string }>();

  protected readonly gradients = GRADIENT_PRESETS.map(p => ({ preset: p, nameKey: FILL_GRADIENT_KEYS[p.id], css: `linear-gradient(${90 + p.angle}deg, ${p.stops.join(', ')})` }));
  protected readonly patterns = computed(() => PATTERN_PRESETS.map(p => ({ preset: p, css: patternSvgUrl(p, '#' + this.patternFore(), '#' + this.color2()) })));

  /** What the page shows with the choice, drawn as the page draws it. */
  protected readonly previewCss = computed(() => {
    const tab = this.tab();
    if (tab === 'pattern') return patternSvgUrl(this.pattern(), '#' + this.patternFore(), '#' + this.color2()) + ' repeat';
    if (tab === 'picture') {
      const pic = this.picture();
      return pic ? pageBackgroundCss(this.color(), { kind: 'picture', ...pic, tile: this.tile() }) : '#' + this.color();
    }
    return pageBackgroundCss(this.color(), this.gradient());
  });
  protected readonly canApply = computed(() => this.tab() !== 'picture' || !!this.picture());

  private gradient(): PageFill {
    const p = this.preset();
    if (p) return { kind: 'gradient', color2: hex(p.stops[p.stops.length - 1]), angle: p.angle, stops: p.stops.map(hex) };
    return { kind: 'gradient', color2: this.color2(), angle: this.angle() };
  }

  protected usePreset(p: GradientPreset): void {
    this.preset.set(p);
    this.angle.set(p.angle);
  }

  protected setColor(which: 'color' | 'color2' | 'patternFore', value: string): void {
    this[which].set(hex(value));
    if (which !== 'patternFore') this.preset.set(null);
  }

  protected setAngle(text: string): void {
    const n = parseInt(text, 10);
    if (Number.isFinite(n)) this.angle.set(((n % 360) + 360) % 360);
    this.preset.set(null);
  }

  protected async choose(file: File): Promise<void> {
    const doc = this.session.doc;
    if (!doc) return;
    try {
      this.picture.set(await doc.addImage(file, file.name, null));
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  protected async apply(): Promise<void> {
    const tab = this.tab();
    if (tab === 'gradient') {
      const fill = this.gradient();
      this.commands.applyPageFill(fill.kind === 'gradient' && fill.stops ? fill.stops[0] : this.color(), fill);
    } else if (tab === 'picture') {
      const pic = this.picture();
      if (pic) this.commands.applyPageFill(this.color(), { kind: 'picture', ...pic, tile: this.tile() });
    } else {
      const pattern = this.pattern();
      const image = await this.patternImage(pattern);
      if (!image) return;
      this.commands.applyPageFill(this.patternFore(), { kind: 'pattern', pattern: pattern.id, color2: this.color2(), ...image });
    }
    this.closed.emit();
  }

  /** The pattern's bitmap in the package, added once per pattern while the dialog is open. */
  private async patternImage(p: PatternPreset): Promise<{ relId: string; src: string } | null> {
    const doc = this.session.doc;
    if (!doc) return null;
    const known = this.patternRels.get(p.id);
    if (known) return known;
    try {
      const image = await doc.addImage(new Blob([patternPng(p) as BlobPart], { type: 'image/png' }), `pattern-${p.id}.png`, null);
      this.patternRels.set(p.id, image);
      return image;
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
      return null;
    }
  }
}
