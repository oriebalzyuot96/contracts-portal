import type { SidePanel } from '../core/enums/side-panel.enum';
import type { TranslationKey } from '../core/i18n/translation-key';
import type { IconNameRef } from '../shared/ui/icon/icon-name.enum';

/** A tab of the contract tools panel. */
export interface ToolTab {
  readonly panel: SidePanel;
  readonly icon: IconNameRef;
  readonly label: TranslationKey;
  readonly testId: string;
}
