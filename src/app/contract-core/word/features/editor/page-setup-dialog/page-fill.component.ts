import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { pickFile } from '../../../core/utils/pick-file.util';
import type { PageFill } from '../../../engine/page-fill';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { FILL_KINDS } from './constants/page-fill.constants';
import { type FillKind } from './types/page-fill.types';

const DEFAULT_SECOND = '5B9BD5';

/** What lies over the page colour: nothing, a gradient to a second colour, or a picture (stretched or tiled). */
@Component({
  selector: 'dc-wce-page-fill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dropdown, TextField, TranslatePipe],
  templateUrl: './page-fill.component.html',
})
export class PageFillSection {
  private readonly commands = inject(EditorCommandsService);
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly start = this.session.doc?.pageFill ?? null;

  protected readonly kind = signal<FillKind>(this.start && this.start.kind !== 'pattern' ? this.start.kind : 'solid');
  protected readonly color2 = signal(this.start?.kind === 'gradient' ? this.start.color2 : DEFAULT_SECOND);
  protected readonly angle = signal(this.start?.kind === 'gradient' ? this.start.angle : 90);
  protected readonly tile = signal(this.start?.kind === 'picture' ? this.start.tile : false);
  protected readonly options: DropdownOption<FillKind>[] = FILL_KINDS.map(k => ({
    value: k.kind,
    label: this.i18n.t(k.key as never),
    testId: 'page-fill-' + k.kind,
  }));

  private color(): string | null {
    return this.session.doc?.pageColor ?? null;
  }

  protected setKind(kind: FillKind): void {
    this.kind.set(kind);
    if (kind !== 'picture') this.apply();
  }

  protected setAngle(text: string): void {
    const n = parseInt(text, 10);
    if (Number.isFinite(n)) this.angle.set(((n % 360) + 360) % 360);
    this.apply();
  }

  protected setColor2(hex: string): void {
    this.color2.set(hex.replace('#', '').toUpperCase());
    this.apply();
  }

  protected setTile(on: boolean): void {
    this.tile.set(on);
    const fill = this.session.doc?.pageFill;
    if (fill?.kind === 'picture') this.commands.applyPageFill(this.color(), { ...fill, tile: on });
  }

  private apply(): void {
    const fill: PageFill | null = this.kind() === 'gradient' ? { kind: 'gradient', color2: this.color2(), angle: this.angle() } : null;
    this.commands.applyPageFill(this.color(), fill);
  }

  protected async choose(): Promise<void> {
    const { doc, editor } = this.session;
    const file = await pickFile('image/*');
    if (!file || !doc || !editor) return;
    try {
      const { relId, src } = await doc.addImage(file, file.name, null);
      this.commands.applyPageFill(this.color(), { kind: 'picture', relId, src, tile: this.tile() });
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }
}
