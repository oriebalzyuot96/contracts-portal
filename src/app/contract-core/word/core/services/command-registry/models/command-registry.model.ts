import { CommandGroup } from '../enums/command-group.enum';
import { IconNameRef } from '../../../../shared/ui/icon/icon-name.enum';
import { TranslationKey } from '../../../i18n/translation-key';

/** One editor command as menus, tooltips, the palette and the shortcuts panel show it. */
export interface CommandDef {
  id: string;
  label: TranslationKey;
  group: CommandGroup;
  /** Windows-style keys ("Ctrl+Shift+E"), alternatives split by " / "; Ctrl reads ⌘ on a Mac. */
  keys?: string;
  icon?: IconNameRef;
  /** Extra words the palette matches, in English and Arabic. */
  keywords?: string;
  /** The keys are pressed to run it (the engine owns the behaviour). */
  viaKeys?: boolean;
  /** A gesture or a key that only works in a place (a comment box), listed but not run from the palette. */
  listOnly?: boolean;
}

export interface EditorCommand extends CommandDef {
  run?: () => unknown;
  /** Whether it can run now; checked when the palette opens. */
  enabled?: () => boolean;
}

/** A command with what the palette and the panel show for it. */
export interface CommandView {
  command: EditorCommand;
  label: string;
  keys: string;
  texts: string[];
  id: string;
}
