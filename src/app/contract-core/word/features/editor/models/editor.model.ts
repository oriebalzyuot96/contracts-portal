import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Editor } from '../../../engine/editor';
import { EditorMode } from '../../../core/enums/editor-mode.enum';
import { IconName } from '../../../shared/ui/icon/icon-name.enum';
import { Paragraph } from '../../../engine/model';
import { Revision } from '../../../engine/revisions';
import { ShapeTextMode } from '../../../core/enums/shape-text-mode.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { PagePart } from '../../../core/enums/editor-action.enum';
import { WrapKind } from '../../../engine/objects.enum';

export interface ModeOption {
  id: EditorMode;
  label: TranslationKey;
  title: TranslationKey;
  icon: IconName;
}

export interface PlaceholderGroup {
  group: string;
  items: DropdownOption[];
}

/** The word around the caret and where it sits. */
export interface WordAt {
  text: string;
  para: Paragraph;
  start: number;
  end: number;
}

/** What the object menu needs to know about the selected drawing objects. */
export interface ObjectMenuContext {
  turnable: boolean;
  canGroup: boolean;
  isGroup: boolean;
  isPicture?: boolean;
  /** The OCR feature is on, so a picture can offer its text. */
  ocr?: boolean;
  isShape?: boolean;
  isChart?: boolean;
  isFontwork?: boolean;
  shapeText?: ShapeTextMode | null;
  floating?: boolean;
  /** The object is in the body, where a caption can go. */
  inBody?: boolean;
  /** How text wraps around the selected object, for the check mark in Wrap Text. */
  wrap?: WrapKind | null;
}

/** What the text menu needs to know about the caret and the mode. */
export interface TextMenuContext {
  editor: Editor;
  canEdit: boolean;
  canComment: boolean;
  canResolve: boolean;
  /** The signature fields feature is on; the menu offers no field otherwise. */
  signatures: boolean;
  /** Signature fields can be placed only in edit mode. */
  canPlaceFields: boolean;
  revisions: Revision[];
  page: number;
  /** Misspelled word at the caret with its suggestions, when spell check is on. */
  misspelled: { word: string; ideas: string[] } | null;
  /** The click was on the page margin, outside the text: the menu is about the page. */
  inMargin: boolean;
  /** The Character (Font) dialog feature is on. */
  character?: boolean;
  /** The click was on the header or the footer strip of the page margin. */
  zone?: PagePart | null;
  /** Entries of the bullet and the numbering galleries, as the ribbon lists them. */
  bullets?: DropdownOption[];
  numbering?: DropdownOption[];
  /** The paragraph styles to offer, and the one at the caret. */
  styles?: DropdownOption[];
  currentStyle?: string;
  /** The document field (PAGE, TOC, a reference...) around the caret, with its code. */
  field?: { code: string } | null;
  /** The comment whose text holds the caret. */
  comment?: { id: string; resolved: boolean; mine: boolean } | null;
  /** Whole table cells are selected, more than one. */
  cellSelection?: boolean;
}
