/** Word's table cell context menu: Insert, Delete and Select submenus, then the cell and table commands. */
import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { TableAction } from '../../core/enums/editor-action.enum';
import { MenuItem, MenuItemKind } from '../../shared/ui/context-menu/context-menu.types';
import { IconNameRef } from '../../shared/ui/icon/icon-name.enum';
import { TextMenuContext } from './models/editor.model';
import { Translate } from './types/editor.types';
import { sep } from './menu-items.util';
import { menuItem } from './text-menu-parts';

const table = (a: TableAction, label: string, icon?: IconNameRef, testId?: string, more: Partial<MenuItem> = {}): MenuItem =>
  menuItem(MenuPrefix.Table + a, label, icon, { testId, ...more });

const V_ALIGN: readonly [string, string][] = [
  ['top', 'WORD_EDITOR_MENU_V_TOP'],
  ['center', 'WORD_EDITOR_MENU_V_MIDDLE'],
  ['bottom', 'WORD_EDITOR_MENU_V_BOTTOM'],
];
const H_ALIGN: readonly [string, string, IconNameRef][] = [
  ['start', 'WORD_EDITOR_MENU_H_START', 'alignStart'],
  ['center', 'WORD_EDITOR_MENU_H_CENTER', 'alignCenter'],
  ['end', 'WORD_EDITOR_MENU_H_END', 'alignRight'],
];

/** The cell alignment grid: three rows (top, middle, bottom) of three (start, centre, end). */
export function cellAlignItems(t: Translate): MenuItem {
  return {
    id: 'cell-align',
    label: t('WORD_EDITOR_MENU_CELL_ALIGNMENT'),
    kind: MenuItemKind.Icons,
    columns: 3,
    children: V_ALIGN.flatMap(([v, vLabel]) =>
      H_ALIGN.map(([h, hLabel, icon]) => menuItem(`${MenuPrefix.CellAlign}${v}-${h}`, `${t(vLabel)} – ${t(hLabel)}`, icon, { testId: `menu-cell-align-${v}-${h}` }))
    ),
  };
}

export function tableMenuItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  if (!ctx.editor.cellAt() || !ctx.canEdit) return [];
  const caption = !ctx.editor.story;
  return [
    sep('s-table'),
    menuItem('sub-table-insert', t('WORD_EDITOR_INSERT'), 'tableInsert', {
      testId: 'menu-table-insert',
      submenu: [
        table(TableAction.ColBefore, t('WORD_EDITOR_INSERT_COL_BEFORE'), 'right', 'menu-col-before'),
        table(TableAction.ColAfter, t('WORD_EDITOR_INSERT_COL_AFTER'), 'left', 'menu-col-after'),
        table(TableAction.RowAbove, t('WORD_EDITOR_INSERT_ROW_BEFORE'), 'up', 'menu-row-above'),
        table(TableAction.RowBelow, t('WORD_EDITOR_INSERT_ROW_AFTER'), 'down', 'menu-row-below'),
      ],
    }),
    menuItem('sub-table-delete', t('WORD_EDITOR_DELETE'), 'tableRemove', {
      testId: 'menu-table-delete-sub',
      submenu: [
        table(TableAction.ColDelete, t('WORD_EDITOR_TABLE_COL_DELETE'), 'trash', 'menu-table-col-delete'),
        table(TableAction.RowDelete, t('WORD_EDITOR_TABLE_ROW_DELETE'), 'trash', 'menu-table-row-delete'),
        table(TableAction.TableDelete, t('WORD_EDITOR_TABLE_DELETE'), 'trash', 'menu-table-delete', { danger: true }),
      ],
    }),
    menuItem('sub-table-select', t('WORD_EDITOR_MENU_SELECT'), 'pointer', {
      testId: 'menu-table-select',
      submenu: [
        menuItem(MenuAction.SelectCell, t('WORD_EDITOR_MENU_SELECT_CELL'), undefined, { testId: 'menu-table-select-cell' }),
        table(TableAction.SelectColumn, t('WORD_EDITOR_TABLE_SELECT_COLUMN'), undefined, 'menu-table-select-column'),
        table(TableAction.SelectRow, t('WORD_EDITOR_TABLE_SELECT_ROW'), undefined, 'menu-table-select-row'),
        table(TableAction.SelectTable, t('WORD_EDITOR_TABLE_SELECT_TABLE'), undefined, 'menu-table-select-table'),
      ],
    }),
    table(TableAction.Merge, t('WORD_EDITOR_TABLE_MERGE'), 'mergeCells', 'menu-table-merge', { disabled: !ctx.cellSelection }),
    table(TableAction.Split, t('WORD_EDITOR_TABLE_SPLIT'), 'table', 'menu-table-split-cell'),
    table(TableAction.DistributeRows, t('WORD_EDITOR_TABLE_DISTRIBUTE_ROWS'), 'distributeV', 'menu-table-distribute-rows'),
    table(TableAction.DistributeColumns, t('WORD_EDITOR_TABLE_DISTRIBUTE_COLUMNS'), 'distributeH', 'menu-table-distribute-columns'),
    table(TableAction.CellLook, t('WORD_EDITOR_PARA_BORDERS'), 'bordersAll', 'menu-table-borders'),
    menuItem('sub-table-direction', t('WORD_EDITOR_TEXT_DIRECTION'), 'direction', {
      testId: 'menu-table-direction',
      submenu: [
        table(TableAction.TextAcross, t('WORD_EDITOR_TABLE_TEXT_ACROSS'), undefined, 'menu-table-text-across'),
        table(TableAction.TextDown, t('WORD_EDITOR_TABLE_TEXT_DOWN'), undefined, 'menu-table-text-down'),
        table(TableAction.TextUp, t('WORD_EDITOR_TABLE_TEXT_UP'), undefined, 'menu-table-text-up'),
      ],
    }),
    menuItem('sub-cell-align', t('WORD_EDITOR_MENU_CELL_ALIGNMENT'), 'alignMiddle', { testId: 'menu-cell-align', submenu: [cellAlignItems(t)] }),
    menuItem('sub-table-autofit', t('WORD_EDITOR_MENU_AUTOFIT'), 'fitWidth', {
      testId: 'menu-table-autofit-sub',
      submenu: [
        table(TableAction.AutoFit, t('WORD_EDITOR_TABLE_AUTOFIT'), 'fitWidth', 'menu-table-autofit'),
        table(TableAction.Size, t('WORD_EDITOR_MENU_COLUMN_WIDTHS'), 'table', 'menu-table-size'),
      ],
    }),
    table(TableAction.Properties, t('WORD_EDITOR_TABLE_PROPERTIES'), 'settings', 'menu-table-properties'),
    ...(caption ? [table(TableAction.Caption, t('WORD_EDITOR_INSERT_CAPTION'), 'text', 'menu-table-caption')] : []),
    menuItem('sub-table-more', t('WORD_EDITOR_MENU_MORE_TABLE'), 'more', {
      testId: 'menu-table-more',
      submenu: [
        table(TableAction.TableToText, t('WORD_EDITOR_TABLE_TO_TEXT'), 'text', 'menu-table-to-text'),
        table(TableAction.SplitTable, t('WORD_EDITOR_TABLE_SPLIT_TABLE'), 'table', 'menu-table-split'),
        table(TableAction.MergeNext, t('WORD_EDITOR_TABLE_MERGE_NEXT'), 'table', 'menu-table-merge-next'),
        table(TableAction.HeaderRows, t('WORD_EDITOR_TABLE_HEADER_ROWS'), 'table', 'menu-table-header-rows'),
        table(TableAction.RowBreakKeep, t('WORD_EDITOR_TABLE_ROW_BREAK_KEEP'), 'table', 'menu-table-row-keep'),
        table(TableAction.RowBreakAllow, t('WORD_EDITOR_TABLE_ROW_BREAK_ALLOW'), 'table', 'menu-table-row-break'),
        table(TableAction.AlignStart, t('WORD_EDITOR_TABLE_ALIGN_START'), 'alignStart', 'menu-table-align-start'),
        table(TableAction.AlignCenter, t('WORD_EDITOR_TABLE_ALIGN_CENTER'), 'alignCenter', 'menu-table-align-center'),
        table(TableAction.AlignEnd, t('WORD_EDITOR_TABLE_ALIGN_END'), 'alignRight', 'menu-table-align-end'),
        table(TableAction.Sort, t('WORD_EDITOR_TABLE_SORT'), 'down', 'menu-table-sort'),
        table(TableAction.Formula, t('WORD_EDITOR_TABLE_FORMULA'), 'formula', 'menu-table-formula'),
      ],
    }),
  ];
}
