/** Builders shared by the editor's option lists. */
import { TranslationKey } from '../../core/i18n/translation-key';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';
import { Translate } from './types/editor.types';

export const options = <T>(t: Translate, list: [T, TranslationKey][]): DropdownOption<T>[] =>
  list.map(([value, key]) => ({ value, label: t(key) }));
export const withShortcuts = (
  list: DropdownOption[],
  keys: Record<string, string>
): DropdownOption[] => list.map(o => (keys[o.value] ? { ...o, shortcut: keys[o.value] } : o));
