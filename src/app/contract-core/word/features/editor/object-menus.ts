import { QUICK_ADD_TYPES } from '../../engine/fields';
import { TranslationKey } from '../../core/i18n/translation-key';
import { IconName } from '../../shared/ui/icon/icon-name.enum';
import { AlignMode, FieldStore } from '../../engine/field-store';
import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { FIELD_ICON, FIELD_TYPE_LABEL } from '../../shared/constants/field-ui.constants';
import { MenuItem, MenuItemKind } from '../../shared/ui/context-menu/context-menu.types';
import { Translate } from './types/editor.types';
import { sep, heading } from './menu-items.util';

/** Right-click on the field layer: quick add on an empty spot, or actions on the selected fields. */
export function fieldMenu(store: FieldStore, t: Translate): MenuItem[] {
  if (!store.selection.size) {
    return [
      heading('h', t('WORD_EDITOR_ADD_HERE')),
      {
        id: 'quick-add',
        label: t('WORD_EDITOR_ADD_HERE'),
        kind: MenuItemKind.Icons,
        children: QUICK_ADD_TYPES.map(type => ({
          id: MenuPrefix.Add + type,
          label: t(FIELD_TYPE_LABEL[type]),
          icon: FIELD_ICON[type],
          testId: 'menu-add-' + type,
        })),
      },
      sep('s'),
      {
        id: MenuAction.Paste,
        label: t('WORD_EDITOR_PASTE'),
        icon: 'paste',
        testId: 'menu-paste',
        kbd: 'Ctrl+V',
        disabled: !store.clipboard.length,
      },
      {
        id: MenuAction.SelectPage,
        label: t('WORD_EDITOR_SELECT_PAGE_FIELDS'),
        icon: 'grid',
        testId: 'menu-select-page',
        kbd: 'Ctrl+A',
      },
    ];
  }
  const selected = store.selected();
  const locked = selected.every(f => f.locked);
  const items: MenuItem[] = [
    {
      id: MenuAction.Copy,
      label: t('WORD_EDITOR_COPY'),
      icon: 'copy',
      testId: 'menu-copy',
      kbd: 'Ctrl+C',
    },
    {
      id: MenuAction.Paste,
      label: t('WORD_EDITOR_PASTE'),
      icon: 'paste',
      testId: 'menu-paste',
      kbd: 'Ctrl+V',
      disabled: !store.clipboard.length,
    },
    {
      id: MenuAction.Duplicate,
      label: t('WORD_EDITOR_DUPLICATE'),
      icon: 'plus',
      testId: 'menu-duplicate',
      kbd: 'Ctrl+D',
    },
    {
      id: MenuAction.Painter,
      label: t('WORD_EDITOR_PAINTER'),
      icon: 'palette',
      testId: 'menu-painter',
      disabled: selected.length !== 1,
    },
    {
      id: MenuAction.Lock,
      label: t(locked ? 'WORD_EDITOR_UNLOCK_FIELD' : 'WORD_EDITOR_LOCK_FIELD'),
      icon: 'lock',
      testId: 'menu-lock',
    },
    sep('s1'),
    heading('h', t('WORD_EDITOR_ASSIGN_TO')),
    {
      id: 'assign',
      label: t('WORD_EDITOR_ASSIGN_TO'),
      kind: MenuItemKind.Chips,
      children: store.signers.map((sg, i) => ({
        id: MenuPrefix.Assign + sg.id,
        label: sg.name,
        color: sg.color,
        testId: 'menu-assign-' + i,
        current: selected.every(f => f.signerId === sg.id),
      })),
    },
  ];
  if (selected.length > 1) {
    items.push(heading('h-align', t('WORD_EDITOR_ALIGNMENT')), {
      id: 'align',
      label: t('WORD_EDITOR_ALIGNMENT'),
      kind: MenuItemKind.Icons,
      children: ALIGN_ITEMS.map(([mode, icon, label]) => ({
        id: MenuPrefix.Align + mode,
        label: t(label),
        icon,
        testId: 'menu-align-' + mode,
      })),
    });
  }
  items.push(sep('s2'), {
    id: MenuAction.Delete,
    label: t('WORD_EDITOR_DELETE'),
    icon: 'trash',
    testId: 'menu-delete',
    danger: true,
    kbd: 'Del',
  });
  return items;
}

const ALIGN_ITEMS: readonly [AlignMode, IconName, TranslationKey][] = [
  [AlignMode.Left, IconName.AlignLeft, 'WORD_EDITOR_ALIGN_LEFT'],
  [AlignMode.Center, IconName.AlignCenter, 'WORD_EDITOR_CENTER_SHORT'],
  [AlignMode.Right, IconName.AlignRight, 'WORD_EDITOR_ALIGN_RIGHT'],
  [AlignMode.Top, IconName.AlignTop, 'WORD_EDITOR_ALIGN_TOP'],
  [AlignMode.Middle, IconName.AlignMiddle, 'WORD_EDITOR_ALIGN_MIDDLE'],
  [AlignMode.Bottom, IconName.AlignBottom, 'WORD_EDITOR_ALIGN_BOTTOM'],
];

export { objectMenu } from './object-menu';
