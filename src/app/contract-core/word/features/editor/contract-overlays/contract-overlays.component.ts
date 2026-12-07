import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AutosaveService } from '../../../core/services/autosave/autosave.service';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { TypingAssistService } from '../../../core/services/typing-assist/typing-assist.service';
import type { CaretSpot } from '../../../core/services/typing-assist/models/typing-assist.model';
import { keepEditorFocus } from '../../../core/utils/focus.util';
import { formatDateTime } from '../../../core/utils/date.util';
import { SuggestionKind } from '../../../engine/suggestions';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { PreviewKind } from '../../../core/enums/preview-kind.enum';
import { variableProblemLabel } from '../../../shared/constants/variable-labels.constants';

const CHIP_LABELS: Record<SuggestionKind, TranslationKey> = {
  tafqeet: 'WORD_EDITOR_SUGGEST_TAFQEET',
  date: 'WORD_EDITOR_SUGGEST_DATE',
  crossRef: 'WORD_EDITOR_SUGGEST_CROSSREF',
  toc: 'WORD_EDITOR_SUGGEST_TOC',
  indexEntry: 'WORD_EDITOR_SUGGEST_INDEX',
  variable: 'WORD_EDITOR_SUGGEST_VARIABLE',
};

/**
 * What the contract tools show over the editor: the preview and recovery banners, and, at the
 * caret, the completion ghost text, the completion list and the suggestion chip.
 */
@Component({
  selector: 'dc-wce-contract-overlays',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, IconButton, TranslatePipe],
  templateUrl: './contract-overlays.component.html',
  styleUrl: './contract-overlays.component.scss',
})
export class ContractOverlays {
  protected readonly Preview = PreviewKind;
  protected readonly tools = inject(ContractToolsService);
  protected readonly autosave = inject(AutosaveService);
  protected readonly typing = inject(TypingAssistService);
  private readonly i18n = inject(I18nService);
  protected readonly keepFocus = keepEditorFocus;
  protected readonly chipLabels = CHIP_LABELS;
  protected readonly problemLabel = variableProblemLabel;

  protected readonly offerTime = computed(() => {
    const o = this.autosave.offer();
    return o ? formatDateTime(o.time, this.i18n.dateLocale) : '';
  });

  /** Fixed placement at the caret: after it for left-to-right text, before it for right-to-left. */
  protected place(at: CaretSpot, below: boolean): Record<string, string> {
    const top = below ? at.y + 4 : at.y - at.height;
    return at.rtl
      ? { top: `${top}px`, left: `${at.x}px`, transform: 'translateX(-100%)' }
      : { top: `${top}px`, left: `${at.x}px` };
  }

  protected ghostStyle(at: CaretSpot): Record<string, string> {
    const style: Record<string, string> = {
      ...this.place(at, false),
      'font-size': `${at.fontPx}px`,
      'line-height': `${at.height}px`,
    };
    if (at.lineTop !== undefined && at.lineHeight !== undefined) {
      style['top'] = `${at.lineTop}px`;
      style['line-height'] = `${at.lineHeight}px`;
    }
    if (at.font) style['font-family'] = at.font;
    return style;
  }

  /** The completion as drawn: a zero-width joiner first when the typed letter joins it, so Arabic reads as one word. */
  protected ghostText(rest: string, at: CaretSpot): string {
    return at.joins ? `‍${rest}` : rest;
  }
}
