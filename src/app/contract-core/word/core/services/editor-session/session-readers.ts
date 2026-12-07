import type { EditorSessionService } from './editor-session.service';
import { DocxDocument } from '../../../engine/document';
import type { Editor } from '../../../engine/editor';
import { drawingObject } from '../../../engine/objects';
import { isChartRun } from '../../../engine/chart-ns';
import type { EditorView } from '../../../engine/view';
import { LATENT } from '../../../engine/styles';
import { attr, child } from '../../../engine/xml';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { ParagraphAlign } from '../../enums/editor-action.enum';
import { CommentView, FormatState, PainterState } from '../../models/editor.models';
import { BASE_FONTS, DEFAULT_COLOR, TWIPS_PER_LINE } from './constants/editor-session.constants';
import { fontOption } from './editor-session.constants';
import { ObjectState } from './models/editor-session.model';
import { ShapeTextMode } from '../../enums/shape-text-mode.enum';
import { WrapKind } from '../../../engine/objects.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { I18nService } from '../i18n/i18n.service';
import { boundedStrings, StorageService } from '../storage/storage.service';

/** The people saved on this device, or two sample names the first time. */
export function savedUsers(storage: StorageService, i18n: I18nService): string[] {
  const saved = storage.readJson(StorageKey.Users, [], boundedStrings(100, 120));
  return saved.length
    ? saved
    : [i18n.t('WORD_EDITOR_USER_SAMPLE_EDITOR'), i18n.t('WORD_EDITOR_USER_SAMPLE_REVIEWER')];
}

/** The fonts offered: the base list, then every font the document's styles name. */
export function documentFonts(doc: DocxDocument): DropdownOption[] {
  const names = new Set(BASE_FONTS);
  for (const s of doc.styles.styles.values()) {
    const f = attr(child(s.rPr, 'rFonts'), 'ascii');
    if (f) names.add(f);
  }
  return [...names].map(fontOption);
}

/** The style gallery: the paragraph styles, and the built-in headings and title not defined yet. */
export function styleGallery(doc: DocxDocument): DropdownOption[] {
  const own = doc.styles.paragraphStyles().map(s => ({ value: s.id, label: s.name }));
  const latent = LATENT.filter(
    ([id, name]) => !own.some(o => o.value === id || o.label.toLowerCase() === name.toLowerCase())
  );
  return [...own, ...latent.map(([value, label]) => ({ value, label }))];
}

/** The top-level comments with the text they mark and their replies. */
export function commentViews(
  doc: DocxDocument,
  editor: Editor,
  quotes: Map<string, string> = editor.commentQuotes()
): CommentView[] {
  const replies = new Map<string, typeof doc.comments>();
  for (const c of doc.comments) {
    if (!c.parent) continue;
    const list = replies.get(c.parent);
    if (list) list.push({ ...c });
    else replies.set(c.parent, [{ ...c }]);
  }
  return doc.comments
    .filter(c => !c.parent)
    .map(c => ({ ...c, quote: quotes.get(c.id) ?? '', replies: replies.get(c.id) ?? [] }));
}

/** The character and paragraph formatting at the caret, as the toolbar shows it. */
export function caretFormat(editor: Editor, doc: DocxDocument): FormatState {
  const s = editor.currentStyle();
  const p = editor.currentPara();
  const a = doc.styles.para(p.pPr);
  const complex = s.rtl;
  const level = a.numId && a.numId !== '0' ? doc.numbering.level(a.numId, a.ilvl ?? 0) : null;
  const bullet = level?.numFmt === 'bullet';
  const jc = a.jc ?? ParagraphAlign.Start;
  return {
    bold: complex ? s.boldCs : s.bold,
    italic: complex ? s.italicCs : s.italic,
    underline: !!s.underline,
    strike: s.strike,
    highlight: editor.highlightAt(),
    style: doc.styles.paragraphStyleId(p.pPr) ?? '',
    font: complex ? s.fontCs : s.font,
    size: complex ? s.sizeCs : s.size,
    color: s.color ?? DEFAULT_COLOR,
    align: jc === 'left' ? ParagraphAlign.Start : jc === 'right' ? ParagraphAlign.End : jc,
    rtl: !!a.bidi,
    line: a.lineRule === 'auto' || !a.lineRule ? (a.line ?? TWIPS_PER_LINE) / TWIPS_PER_LINE : 1,
    bullet,
    number: !!level && !bullet,
  };
}

/** What the selected floating objects allow; `wrap` is null when nothing is selected. */
export function selectedObjectState(editor: Editor, view: EditorView | null): ObjectState {
  const ref = view?.selectedObject;
  const object = ref ? editor.objectInfo(ref) : null;
  const all = view?.objects.all ?? [];
  const shape = all.length === 1 && object?.shape && !object.group ? object.shape : null;
  return {
    selected: !!object,
    turnable: !!object && all.some(r => editor.objectInfo(r)?.turnable),
    canGroup: all.length > 1 && all.every(r => editor.canGroup(r)),
    isGroup: all.length === 1 && object?.kind === 'anchor' && !!object.group,
    isPicture:
      all.length === 1 &&
      !!object?.src &&
      !object.shape &&
      !object.group &&
      drawingObject(object.run)?.localName === 'pic',
    isShape: !!shape && drawingObject(object!.run)?.localName === 'wsp',
    isChart: all.length === 1 && !!object && isChartRun(object.run),
    isFontwork: !!shape?.fontwork,
    shapeText:
      !shape || !ref || shape.fontwork
        ? null
        : shape.blocks
          ? ShapeTextMode.Edit
          : editor.canAddShapeText(ref)
            ? ShapeTextMode.Add
            : null,
    isFloating: all.length === 1 && object?.kind === 'anchor',
    wrap: !object
      ? null
      : object.kind === 'image'
        ? WrapKind.Inline
        : object.behind
          ? WrapKind.Behind
          : object.wrapping === 'none'
            ? WrapKind.Front
            : object.wrapping === 'topBottom'
              ? WrapKind.TopBottom
              : object.wrapping === 'tight'
                ? WrapKind.Tight
                : object.wrapping === 'through'
                  ? WrapKind.Through
                  : WrapKind.Square,
  };
}

/** Paints copied formatting on the selection, or on the word at the caret; false when there is no word there. */
export function paintFormatAtSelection(ed: Editor, fmt: PainterState['fmt']): boolean {
  if (ed.collapsed) {
    const pos = ed.sel.focus;
    const para = ed.para(pos.pid);
    const [a, b] = ed.wordRange(para, pos.off);
    if (b <= a) return false;
    ed.setSelection({ pid: para.id, off: a }, { pid: para.id, off: b });
  }
  ed.paintFormat(fmt);
  return true;
}

/** Puts what the selected objects allow into the session's signals. */
export function publishObjectState(s: EditorSessionService, o: ObjectState): void {
  s.objectSelected.set(o.selected);
  s.objectTurnable.set(o.turnable);
  s.canGroup.set(o.canGroup);
  s.isGroup.set(o.isGroup);
  s.isPicture.set(o.isPicture);
  s.isShape.set(o.isShape);
  s.isChart.set(o.isChart);
  s.isFontwork.set(o.isFontwork);
  s.shapeText.set(o.shapeText);
  s.isFloating.set(o.isFloating);
  if (o.wrap) s.wrapValue.set(o.wrap);
}
