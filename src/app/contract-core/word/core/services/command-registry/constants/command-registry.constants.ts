import { CommandGroup } from '../enums/command-group.enum';
import { TranslationKey } from '../../../i18n/translation-key';

export const COMMAND_GROUP_LABELS: Record<CommandGroup, TranslationKey> = {
  [CommandGroup.Typing]: 'WORD_EDITOR_KEYS_GROUP_TYPING',
  [CommandGroup.Formatting]: 'WORD_EDITOR_KEYS_GROUP_FORMATTING',
  [CommandGroup.Paragraphs]: 'WORD_EDITOR_KEYS_GROUP_PARAGRAPHS',
  [CommandGroup.Insert]: 'WORD_EDITOR_KEYS_GROUP_INSERT',
  [CommandGroup.Tables]: 'WORD_EDITOR_KEYS_GROUP_TABLES',
  [CommandGroup.Review]: 'WORD_EDITOR_KEYS_GROUP_REVIEW',
  [CommandGroup.View]: 'WORD_EDITOR_KEYS_GROUP_VIEW',
  [CommandGroup.Navigation]: 'WORD_EDITOR_KEYS_GROUP_NAVIGATION',
  [CommandGroup.Dictation]: 'WORD_EDITOR_KEYS_GROUP_DICTATION',
  [CommandGroup.File]: 'WORD_EDITOR_KEYS_GROUP_FILE',
};
