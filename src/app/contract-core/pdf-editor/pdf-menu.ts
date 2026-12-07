import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfEditorFeatures } from './models/features-pdf-editor-features.model';
import { AlignMode } from './pdf-arrange';
import type { PdfMenuAction } from './types/menu-pdf-menu-action.types';
import type { PdfMenuContext } from './models/menu-pdf-menu-context.model';
import type { PdfMenuState } from './models/menu-pdf-menu-state.model';
import type { PdfMenuItem } from './models/menu-pdf-menu-item.model';
import { MENU_ADDABLE_TYPES } from './constants/menu.constants';

/** The tools of one page, as the thumbnail menu lists them. */
function pageToolItems(page: number, pages: number): PdfMenuItem[] {
  return [
    { action: 'pageRotateRight', label: 'PDF_EDITOR_PAGE_ROTATE_RIGHT', disabled: false },
    { action: 'pageRotateLeft', label: 'PDF_EDITOR_PAGE_ROTATE_LEFT', disabled: false },
    { action: 'pageMoveUp', label: 'PDF_EDITOR_PAGE_MOVE_UP', disabled: page <= 0, separatorBefore: true },
    { action: 'pageMoveDown', label: 'PDF_EDITOR_PAGE_MOVE_DOWN', disabled: page >= pages - 1 },
    { action: 'pageDuplicate', label: 'PDF_EDITOR_PAGE_DUPLICATE', disabled: false, separatorBefore: true },
    { action: 'pageInsertBlank', label: 'PDF_EDITOR_PAGE_INSERT_BLANK_AFTER', disabled: false },
    { action: 'pageFlatten', label: 'PDF_EDITOR_FLATTEN_MENU', disabled: false },
    { action: 'pageDelete', label: 'PDF_EDITOR_PAGE_DELETE_MENU', disabled: pages < 1, danger: true, separatorBefore: true },
  ];
}

export function menuItems(
  state: PdfMenuState,
  pages: number,
  hasClipboard: boolean,
  addable: ReadonlySet<string> | null = null,
  extra: PdfMenuContext = {}
): PdfMenuItem[] {
  if (state.pageTools) return pageToolItems(state.page, pages);
  const recipients = (extra.recipients?.length ?? 0) > 1 ? extra.recipients! : null;
  if (!state.field) {
    return [
      ...(recipients
        ? [
            {
              action: 'recipient:' as const,
              label: 'PDF_EDITOR_MENU_ADD_FOR',
              kind: 'heading' as const,
              disabled: true,
            },
            {
              action: 'recipient:*' as const,
              label: 'PDF_EDITOR_MENU_ADD_FOR',
              kind: 'recipients' as const,
              recipients,
              disabled: false,
            },
          ]
        : []),
      {
        action: 'paste',
        label: 'PDF_EDITOR_MENU_PASTE_HERE',
        shortcut: 'Ctrl+V',
        disabled: !hasClipboard,
      },
      ...MENU_ADDABLE_TYPES.filter(item => !addable || addable.has(item.type)).map(
        (item, index): PdfMenuItem => ({
          action: `add:${item.type}`,
          label: 'PDF_EDITOR_MENU_ADD_FIELD',
          typeLabel: item.label,
          icon: item.icon,
          disabled: !state.at,
          separatorBefore: index === 0,
        })
      ),
      ...(extra.anchorFields
        ? [
            {
              action: 'anchorFields' as const,
              label: 'PDF_EDITOR_MENU_ANCHOR_FIELDS',
              disabled: false,
            },
          ]
        : []),
      {
        action: 'selectPage',
        label: 'PDF_EDITOR_MENU_SELECT_PAGE',
        shortcut: 'Ctrl+A',
        disabled: false,
        separatorBefore: !extra.anchorFields,
      },
      { action: 'fieldsList', label: 'PDF_EDITOR_FIELDS_LIST', disabled: false },
      { action: 'drawField', label: 'PDF_EDITOR_DRAW_FIELD', disabled: false },
      ...(extra.textTools
        ? [
            {
              action: 'textEdit' as const,
              label: 'PDF_EDITOR_MENU_EDIT_TEXT',
              disabled: !state.at,
              separatorBefore: true,
            },
            { action: 'textAdd' as const, label: 'PDF_EDITOR_MENU_ADD_TEXT', disabled: !state.at },
            { action: 'textNote' as const, label: 'PDF_EDITOR_MENU_ADD_NOTE', disabled: !state.at },
          ]
        : []),
    ];
  }
  if ((extra.selected ?? 1) > 1)
    return selectionItems(extra.selected!, extra.hostOwned ?? false, !!extra.selectionLocked);
  const locked = !!state.field.immutable;
  const last = pages - 1;
  return [
    { action: 'properties', label: 'PDF_EDITOR_MENU_PROPERTIES', disabled: locked },
    {
      action: 'sizePosition',
      label: 'PDF_EDITOR_MENU_SIZE_POSITION',
      disabled: locked,
    },
    ...(extra.toggles ?? []).map(
      (toggle, index): PdfMenuItem => ({
        action: `toggle:${toggle.key}`,
        label: toggle.label,
        checked: toggle.checked,
        disabled: locked,
        separatorBefore: index === 0,
      })
    ),
    {
      action: 'duplicate',
      label: 'PDF_EDITOR_MENU_DUPLICATE',
      shortcut: 'Ctrl+D',
      disabled: locked,
      separatorBefore: true,
    },
    { action: 'copy', label: 'PDF_EDITOR_MENU_COPY', shortcut: 'Ctrl+C', disabled: false },
    {
      action: 'paste',
      label: 'PDF_EDITOR_MENU_PASTE',
      shortcut: 'Ctrl+V',
      disabled: !hasClipboard,
    },
    {
      action: 'duplicateNext',
      label: 'PDF_EDITOR_MENU_DUPLICATE_NEXT_PAGE',
      disabled: locked || state.page >= last || !!state.grouped,
    },
    ...(extra.canRepeat && pages > 1
      ? [
          {
            action: 'repeatPages' as const,
            label: 'PDF_EDITOR_MENU_REPEAT_PAGES',
            disabled: locked || !!state.grouped,
          },
        ]
      : []),
    {
      action: 'copyFormat',
      label: 'PDF_EDITOR_MENU_COPY_FORMAT',
      disabled: !extra.hasFormat,
      separatorBefore: true,
    },
    {
      action: 'pasteFormat',
      label: 'PDF_EDITOR_MENU_PASTE_FORMAT',
      disabled: locked || !extra.hasFormat || !extra.formatCopied,
    },
    {
      action: 'lock',
      label: locked ? 'PDF_EDITOR_MENU_UNLOCK' : 'PDF_EDITOR_MENU_LOCK',
      disabled: extra.lockable === false,
    },
    ...(recipients
      ? [
          {
            action: 'selectRecipient' as const,
            label: 'PDF_EDITOR_MENU_SELECT_RECIPIENT',
            disabled: false,
          },
        ]
      : []),
    ...(extra.moveTargets?.length && !locked
      ? [
          {
            action: 'moveTo:' as const,
            label: 'PDF_EDITOR_MENU_MOVE_TO',
            kind: 'heading' as const,
            disabled: true,
            separatorBefore: true,
          },
          {
            action: 'moveTo:*' as const,
            label: 'PDF_EDITOR_MENU_MOVE_TO',
            kind: 'recipients' as const,
            recipients: extra.moveTargets,
            chipAction: 'move' as const,
            disabled: false,
          },
        ]
      : []),
    {
      action: 'movePrevious',
      label: 'PDF_EDITOR_MENU_MOVE_PREVIOUS_PAGE',
      disabled: locked || state.page <= 0 || !!state.grouped,
      separatorBefore: true,
    },
    {
      action: 'moveNext',
      label: 'PDF_EDITOR_MENU_MOVE_NEXT_PAGE',
      disabled: locked || state.page >= last || !!state.grouped,
    },
    {
      action: 'delete',
      label: 'PDF_EDITOR_MENU_DELETE',
      shortcut: 'Del',
      disabled: locked,
      danger: true,
      separatorBefore: true,
    },
  ];
}

/** The menu of a multi-field selection: line them up, spread them, or remove them together. */
function selectionItems(count: number, hostOwned: boolean, allLocked: boolean): PdfMenuItem[] {
  const align = (mode: AlignMode, label: string, first = false): PdfMenuItem => ({
    action: `align:${mode}`,
    label,
    disabled: false,
    separatorBefore: first,
  });
  return [
    {
      action: 'recipient:',
      label: 'PDF_EDITOR_MENU_SELECTED',
      kind: 'heading',
      params: { n: count },
      disabled: true,
    },
    align(AlignMode.Left, 'PDF_EDITOR_MENU_ALIGN_LEFT', true),
    align(AlignMode.Center, 'PDF_EDITOR_MENU_ALIGN_CENTER'),
    align(AlignMode.Right, 'PDF_EDITOR_MENU_ALIGN_RIGHT'),
    align(AlignMode.Top, 'PDF_EDITOR_MENU_ALIGN_TOP', true),
    align(AlignMode.Middle, 'PDF_EDITOR_MENU_ALIGN_MIDDLE'),
    align(AlignMode.Bottom, 'PDF_EDITOR_MENU_ALIGN_BOTTOM'),
    {
      action: 'distribute:horizontal',
      label: 'PDF_EDITOR_MENU_DISTRIBUTE_H',
      disabled: count < 3,
      separatorBefore: true,
    },
    { action: 'distribute:vertical', label: 'PDF_EDITOR_MENU_DISTRIBUTE_V', disabled: count < 3 },
    {
      action: 'matchWidth',
      label: 'PDF_EDITOR_MENU_MATCH_WIDTH',
      disabled: false,
      separatorBefore: true,
    },
    { action: 'matchHeight', label: 'PDF_EDITOR_MENU_MATCH_HEIGHT', disabled: false },
    {
      action: 'lock',
      label: allLocked ? 'PDF_EDITOR_MENU_UNLOCK' : 'PDF_EDITOR_MENU_LOCK',
      disabled: false,
      separatorBefore: true,
    },
    // A screen that owns its fields copies one field at a time, so a selection has no copy there.
    ...(hostOwned
      ? []
      : [
          {
            action: 'copy' as const,
            label: 'PDF_EDITOR_MENU_COPY',
            shortcut: 'Ctrl+C',
            disabled: false,
          },
        ]),
    {
      action: 'deleteSelection',
      label: 'PDF_EDITOR_MENU_DELETE_SELECTED',
      params: { n: count },
      shortcut: 'Del',
      disabled: false,
      danger: true,
      separatorBefore: true,
    },
  ];
}

/**
 * A locked field still takes a right-click while fields are placed, so its menu can unlock it; it
 * stays out of drags and resizes.
 */
export function lockedFieldTakesMenu(
  editing: boolean,
  field: FieldInterfaceNew,
  features: PdfEditorFeatures
): boolean {
  return editing && !!field.immutable && features.lock && features.contextMenu;
}

/** Whether the environment allows a menu action; properties falls back to the host's dialog. */
export function menuItemAllowed(action: PdfMenuAction, features: PdfEditorFeatures): boolean {
  if (action.startsWith('add:') || action.startsWith('recipient:')) return features.addFromMenu;
  if (action.startsWith('align:') || action === 'matchWidth' || action === 'matchHeight')
    return features.align;
  if (action.startsWith('distribute:')) return features.distribute;
  if (action.startsWith('moveTo:')) return features.moveToRecipient;
  if (action.startsWith('toggle:')) return features.fieldMenuToggles;
  switch (action) {
    case 'copyFormat':
    case 'pasteFormat':
      return features.formatPainter;
    case 'lock':
      return features.lock;
    case 'selectPage':
    case 'selectRecipient':
      return features.multiSelect;
    case 'duplicate':
    case 'copy':
    case 'paste':
      return features.copyPaste;
    case 'repeatPages':
      return features.copyPaste;
    case 'fieldsList':
      return features.fieldsList;
    case 'drawField':
      return features.drawField && features.addFromMenu;
    case 'delete':
    case 'deleteSelection':
      return features.deleteFields;
    case 'sizePosition':
      return features.sizePosition;
    case 'anchorFields':
      return features.anchorPlacement;
    case 'textEdit':
    case 'textAdd':
      return features.editText;
    case 'textNote':
      return features.editText && features.annotations;
    case 'duplicateNext':
      return features.copyPaste && features.crossPageDrag;
    case 'movePrevious':
    case 'moveNext':
      return features.crossPageDrag;
    default:
      return true;
  }
}

/** Keeps the menu fully inside the viewport, `margin` px from every edge. */
export function placeMenu(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8
): { left: number; top: number } {
  return {
    left: Math.max(margin, Math.min(x, viewportWidth - width - margin)),
    top: Math.max(margin, Math.min(y, viewportHeight - height - margin)),
  };
}

/** Where a keyboard-opened menu appears: under the focused field, or in the middle of the viewer. */
export function keyboardMenuAnchor(
  box: { left: number; top: number; width: number; height: number } | undefined,
  edge: 'bottom' | 'centre'
): { x: number; y: number } {
  if (!box) return { x: 0, y: 0 };
  return {
    x: box.left + box.width / 2,
    y: edge === 'bottom' ? box.top + box.height : box.top + box.height / 2,
  };
}
