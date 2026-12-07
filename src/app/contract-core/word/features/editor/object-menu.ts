import { TranslationKey } from '../../core/i18n/translation-key';
import { IconName } from '../../shared/ui/icon/icon-name.enum';
import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { ObjectAction } from '../../core/enums/editor-action.enum';
import { ShapeTextMode } from '../../core/enums/shape-text-mode.enum';
import { WrapKind } from '../../engine/objects.enum';
import { MenuItem } from '../../shared/ui/context-menu/context-menu.types';
import { ObjectMenuContext } from './models/editor.model';
import { Translate } from './types/editor.types';
import { sep, tidySeparators } from './menu-items.util';

/** Wrap Text as Word lists it; the current wrapping carries the check mark. */
const WRAPS: readonly [WrapKind, TranslationKey][] = [
  [WrapKind.Inline, 'WORD_EDITOR_WRAP_INLINE'],
  [WrapKind.Square, 'WORD_EDITOR_SQUARE'],
  [WrapKind.Tight, 'WORD_EDITOR_WRAP_TIGHT'],
  [WrapKind.Through, 'WORD_EDITOR_WRAP_THROUGH'],
  [WrapKind.TopBottom, 'WORD_EDITOR_WRAP_TOP_BOTTOM'],
  [WrapKind.Behind, 'WORD_EDITOR_WRAP_BEHIND'],
  [WrapKind.Front, 'WORD_EDITOR_WRAP_FRONT'],
];

type ItemOf = (a: ObjectAction, label: TranslationKey, icon?: IconName, disabled?: boolean) => MenuItem;

function stackItems(ctx: ObjectMenuContext, t: Translate, item: ItemOf): MenuItem[] {
  const wrapTo = (kind: WrapKind, label: TranslationKey): MenuItem => ({ id: MenuPrefix.Wrap + kind, label: t(label), icon: IconName.Layers, testId: 'menu-wrap-' + kind });
  return [
    {
      id: 'sub-front',
      label: t('WORD_EDITOR_BRING_TO_FRONT'),
      icon: IconName.Up,
      testId: 'menu-front',
      submenu: [
        item(ObjectAction.BringToFront, 'WORD_EDITOR_BRING_TO_FRONT', IconName.Up, !ctx.floating),
        item(ObjectAction.BringForward, 'WORD_EDITOR_BRING_FORWARD', IconName.Up, !ctx.floating),
        wrapTo(WrapKind.Front, 'WORD_EDITOR_MENU_BRING_IN_FRONT_TEXT'),
      ],
    },
    {
      id: 'sub-back',
      label: t('WORD_EDITOR_SEND_TO_BACK'),
      icon: IconName.Down,
      testId: 'menu-back',
      submenu: [
        item(ObjectAction.SendToBack, 'WORD_EDITOR_SEND_TO_BACK', IconName.Down, !ctx.floating),
        item(ObjectAction.SendBackward, 'WORD_EDITOR_SEND_BACKWARD', IconName.Down, !ctx.floating),
        wrapTo(WrapKind.Behind, 'WORD_EDITOR_MENU_SEND_BEHIND_TEXT'),
      ],
    },
  ];
}

function positionItems(ctx: ObjectMenuContext, t: Translate, item: ItemOf): MenuItem[] {
  if (!ctx.floating) return [];
  return [
    {
      id: 'sub-anchor',
      label: t('WORD_EDITOR_ANCHOR_HEADING'),
      icon: IconName.Bookmark,
      testId: 'menu-anchor',
      submenu: [
        item(ObjectAction.AnchorPage, 'WORD_EDITOR_ANCHOR_PAGE', IconName.Page),
        item(ObjectAction.AnchorParagraph, 'WORD_EDITOR_ANCHOR_PARAGRAPH', IconName.Text),
        item(ObjectAction.AnchorCharacter, 'WORD_EDITOR_ANCHOR_CHARACTER', IconName.Text),
      ],
    },
    {
      id: 'sub-align',
      label: t('WORD_EDITOR_ALIGN_HEADING'),
      icon: IconName.AlignCenter,
      testId: 'menu-align',
      submenu: [
        item(ObjectAction.AlignLeft, 'WORD_EDITOR_ALIGN_LEFT', IconName.AlignLeft),
        item(ObjectAction.AlignCenter, 'WORD_EDITOR_ALIGN_CENTER', IconName.AlignCenter),
        item(ObjectAction.AlignRight, 'WORD_EDITOR_ALIGN_RIGHT', IconName.AlignRight),
        item(ObjectAction.AlignTop, 'WORD_EDITOR_ALIGN_TOP', IconName.AlignTop),
        item(ObjectAction.AlignMiddle, 'WORD_EDITOR_ALIGN_MIDDLE', IconName.AlignMiddle),
        item(ObjectAction.AlignBottom, 'WORD_EDITOR_ALIGN_BOTTOM', IconName.AlignBottom),
        item(ObjectAction.DistributeH, 'WORD_EDITOR_DISTRIBUTE_H', IconName.AlignCenter),
        item(ObjectAction.DistributeV, 'WORD_EDITOR_DISTRIBUTE_V', IconName.AlignMiddle),
      ],
    },
    item(ObjectAction.SelectionPane, 'WORD_EDITOR_SELECTION_PANE', IconName.Layers),
  ];
}

/**
 * Right click or long press on drawing objects, in Word's order: the clipboard, the object's own
 * commands, picture commands, Bring to Front and Send to Back, caption, Wrap Text and Rotate, then
 * alt text, size and format, grouping, position and delete.
 */
export function objectMenu(ctx: ObjectMenuContext, t: Translate): MenuItem[] {
  const item: ItemOf = (a, label, icon, disabled = false) => ({ id: MenuPrefix.Object + a, label: t(label), icon, disabled, testId: 'menu-' + a });
  const action = (id: MenuAction, label: TranslationKey, icon: IconName, testId: string): MenuItem => ({ id, label: t(label), icon, testId });
  const own: MenuItem[] = [];
  if (ctx.shapeText)
    own.push(item(ObjectAction.ShapeText, ctx.shapeText === ShapeTextMode.Edit ? 'WORD_EDITOR_SHAPE_EDIT_TEXT' : 'WORD_EDITOR_SHAPE_ADD_TEXT', IconName.Text));
  if (ctx.isChart)
    own.push(
      item(ObjectAction.EditChart, 'WORD_EDITOR_CHART_EDIT_MENU', IconName.Chart),
      item(ObjectAction.AltText, 'WORD_EDITOR_ALT_TEXT_MENU', IconName.Image)
    );
  if (ctx.isFontwork) own.push(item(ObjectAction.EditFontwork, 'WORD_EDITOR_FONTWORK_EDIT_MENU', IconName.Fontwork));
  if (ctx.isPicture)
    own.push(
      action(MenuAction.ChangePicture, 'WORD_EDITOR_MENU_CHANGE_PICTURE', IconName.Image, 'menu-change-picture'),
      item(ObjectAction.SavePicture, 'WORD_EDITOR_PICTURE_SAVE', IconName.Download),
      item(ObjectAction.OriginalSize, 'WORD_EDITOR_PICTURE_ORIGINAL_SIZE', IconName.Image),
      ...(ctx.ocr ? [item(ObjectAction.OcrPicture, 'WORD_EDITOR_OCR_INSERT_TEXT', IconName.Text)] : [])
    );
  const wrap: MenuItem = {
    id: 'sub-wrap',
    label: t('WORD_EDITOR_WRAP'),
    icon: IconName.Text,
    testId: 'menu-wrap',
    submenu: WRAPS.map(([kind, label]) => ({ id: MenuPrefix.Wrap + kind, label: t(label), checked: ctx.wrap === kind, testId: 'menu-wrap-to-' + kind })),
  };
  const rotate: MenuItem = {
    id: 'sub-rotate',
    label: t('WORD_EDITOR_ROTATE'),
    icon: IconName.RotateRight,
    disabled: !ctx.turnable,
    testId: 'menu-rotate',
    submenu: [
      item(ObjectAction.RotateRight, 'WORD_EDITOR_ROTATE_RIGHT', IconName.RotateRight),
      item(ObjectAction.RotateLeft, 'WORD_EDITOR_ROTATE_LEFT', IconName.RotateLeft),
      item(ObjectAction.FlipVertical, 'WORD_EDITOR_FLIP_VERTICAL', IconName.FlipV),
      item(ObjectAction.FlipHorizontal, 'WORD_EDITOR_FLIP_HORIZONTAL', IconName.FlipH),
    ],
  };
  const format: MenuItem[] = [
    ...(ctx.isPicture ? [action(MenuAction.AltText, 'WORD_EDITOR_MENU_ALT_TEXT', IconName.Accessibility, 'menu-alt-text')] : []),
    ...(ctx.isShape ? [action(MenuAction.SizePosition, 'WORD_EDITOR_MENU_SIZE_POSITION', IconName.Fit, 'menu-size-position')] : []),
    ...(ctx.isPicture ? [{ ...item(ObjectAction.Picture, 'WORD_EDITOR_MENU_FORMAT_PICTURE', IconName.Palette), testId: 'menu-format-picture' }] : []),
    ...(ctx.isShape
      ? [item(ObjectAction.ShapeFormat, 'WORD_EDITOR_SHAPE_FORMAT_MENU', IconName.Palette), item(ObjectAction.FillPicture, 'WORD_EDITOR_SHAPE_FILL_PICTURE', IconName.Image)]
      : []),
  ];
  return tidySeparators([
    { id: MenuAction.Cut, label: t('WORD_EDITOR_CUT'), icon: IconName.Cut, testId: 'menu-cut-object' },
    { id: MenuAction.CopyText, label: t('WORD_EDITOR_COPY'), icon: IconName.Copy, testId: 'menu-copy-object' },
    { id: MenuAction.PasteText, label: t('WORD_EDITOR_PASTE'), icon: IconName.Paste, testId: 'menu-paste-object' },
    sep('s-clip'),
    ...own,
    sep('s-stack'),
    ...stackItems(ctx, t, item),
    ...(ctx.inBody ? [item(ObjectAction.Caption, 'WORD_EDITOR_INSERT_CAPTION', IconName.Text)] : []),
    wrap,
    rotate,
    sep('s-format'),
    ...format,
    sep('s-group'),
    item(ObjectAction.Group, 'WORD_EDITOR_GROUP', IconName.Group, !ctx.canGroup),
    item(ObjectAction.Ungroup, 'WORD_EDITOR_UNGROUP', IconName.Ungroup, !ctx.isGroup),
    ...positionItems(ctx, t, item),
    sep('s-delete'),
    { ...item(ObjectAction.Delete, 'WORD_EDITOR_REMOVE_OBJECT', IconName.Trash), danger: true, kbd: 'Del' },
  ]);
}
