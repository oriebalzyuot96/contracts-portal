import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FontworkRequest } from '../../../core/services/editor-session/models/editor-session.model';
import { FontworkService } from '../../../core/services/fontwork/fontwork.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { FONTWORK_STYLES, FONTWORK_WARPS, fontworkImage, FontworkLook, FontworkWarp } from '../../../engine/fontwork';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { Button } from '../../../shared/ui/button/button.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Switch } from '../../../shared/ui/switch/switch.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';

const WARP_LABELS: Record<FontworkWarp, TranslationKey> = {
  [FontworkWarp.Plain]: 'WORD_EDITOR_FONTWORK_WARP_PLAIN',
  [FontworkWarp.ArchUp]: 'WORD_EDITOR_FONTWORK_WARP_ARCH_UP',
  [FontworkWarp.ArchDown]: 'WORD_EDITOR_FONTWORK_WARP_ARCH_DOWN',
  [FontworkWarp.Circle]: 'WORD_EDITOR_FONTWORK_WARP_CIRCLE',
  [FontworkWarp.CurveUp]: 'WORD_EDITOR_FONTWORK_WARP_CURVE_UP',
  [FontworkWarp.CurveDown]: 'WORD_EDITOR_FONTWORK_WARP_CURVE_DOWN',
  [FontworkWarp.Wave]: 'WORD_EDITOR_FONTWORK_WARP_WAVE',
  [FontworkWarp.SlantUp]: 'WORD_EDITOR_FONTWORK_WARP_SLANT_UP',
  [FontworkWarp.SlantDown]: 'WORD_EDITOR_FONTWORK_WARP_SLANT_DOWN',
};

const FONTS = ['Arial', 'Tahoma', 'Georgia', 'Times New Roman', 'Verdana', 'Impact', 'Courier New'];
/** The text a gallery tile shows: the first words of the Fontwork, short enough to read in a tile. */
const TILE_TEXT_MAX = 14;

const hex = (css: string) => css.replace('#', '').toUpperCase();

/**
 * Insert and edit Fontwork: the text, a gallery of styles drawn with that text, and the shape,
 * colours, outline, shadow and font of the chosen style, with a live preview.
 */
@Component({
  selector: 'dc-wce-fontwork-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, ColorField, Dialog, Dropdown, Switch, Textarea, TranslatePipe],
  templateUrl: './fontwork-dialog.component.html',
  styleUrl: './fontwork-dialog.component.scss',
})
export class FontworkDialog {
  readonly request = input.required<FontworkRequest>();
  readonly closed = output<void>();
  private readonly fontwork = inject(FontworkService);
  private readonly i18n = inject(I18nService);

  protected readonly text = linkedSignal(() => this.request().text);
  protected readonly look = linkedSignal<FontworkLook>(() => this.request().look);
  protected readonly editing = computed(() => !!this.request().ref);

  protected readonly preview = computed(() => fontworkImage({ ...this.look(), text: this.text() || ' ' }, 560, 170, 'preview'));
  protected readonly tiles = computed(() => {
    const words = (this.text().split('\n')[0] || this.i18n.t('WORD_EDITOR_FONTWORK_SAMPLE')).trim();
    const sample = words.length > TILE_TEXT_MAX ? words.slice(0, TILE_TEXT_MAX).trim() : words;
    const at = this.look();
    return FONTWORK_STYLES.map((s, i) => ({
      style: s,
      src: fontworkImage({ ...s, text: sample }, 150, 64, `tile${i}`),
      label: this.i18n.t(WARP_LABELS[s.warp]),
      selected: s.warp === at.warp && s.fill === at.fill && s.fill2 === at.fill2 && s.outline === at.outline,
    }));
  });

  protected readonly warps: DropdownOption<FontworkWarp>[] = FONTWORK_WARPS.map(value => ({
    value,
    label: this.i18n.t(WARP_LABELS[value]),
    testId: `fontwork-warp-${value}`,
  }));
  protected readonly fonts: DropdownOption<string>[] = FONTS.map(value => ({ value, label: value, testId: `fontwork-font-${value}` }));

  protected css(value: string | null): string {
    return value ? `#${value}` : '';
  }

  protected set(change: Partial<FontworkLook>): void {
    this.look.update(l => ({ ...l, ...change }));
  }

  protected setColor(key: 'fill' | 'fill2' | 'outline', css: string): void {
    this.set({ [key]: css ? hex(css) : key === 'fill' ? '000000' : null });
  }

  protected pick(style: FontworkLook): void {
    this.look.set({ ...style });
  }

  protected async apply(): Promise<void> {
    if (!this.text().trim()) return;
    if (await this.fontwork.apply(this.text().trim(), this.look(), this.request().ref)) this.closed.emit();
  }
}
