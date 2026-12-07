import type { ChartTable } from '../../../../engine/chart-write';
import type { DocxDocument } from '../../../../engine/document';
import type { EditorMode } from '../../../enums/editor-mode.enum';
import type { EditorView } from '../../../../engine/view';
import type { FontworkLook } from '../../../../engine/fontwork';
import type { ObjectRef } from '../../../../engine/editor';
import { ShapeTextMode } from '../../../enums/shape-text-mode.enum';
import type { Signal } from '@angular/core';
import type { WrapKind } from '../../../../engine/objects';

/** Work the shell owns that the session asks for: re-placing comment balloons, re-measuring the page area. */
export interface SessionHooks {
  layout(): void;
  resize(): void;
  /** Switches the working mode quietly, as protection does; a preview uses it to go read only. */
  mode?(mode: EditorMode): void;
}

/** A picture waiting in the Insert Picture dialog; `at` is where it was dropped, in page pixels. */
export interface PictureRequest {
  file: File | null;
  at: { x: number; y: number } | null;
}

/** A chart the Chart dialog prepares: a new one at the caret, or the selected one to edit. */
export interface ChartRequest {
  table: ChartTable;
  ref: ObjectRef | null;
}

/** The Fontwork the Fontwork dialog prepares: a new one when `ref` is null. */
export interface FontworkRequest {
  text: string;
  look: FontworkLook;
  ref: ObjectRef | null;
}

/** What the session's view modes read from the session that owns them. */
export interface SessionViewHost {
  readonly doc: DocxDocument | null;
  readonly view: EditorView | null;
  readonly hooks: SessionHooks;
  readonly mode: Signal<EditorMode>;
  syncDocument(): void;
  focus(): void;
}

/** What the selected floating objects allow, read after every caret move. */
export interface ObjectState {
  selected: boolean;
  turnable: boolean;
  canGroup: boolean;
  isGroup: boolean;
  isPicture: boolean;
  isShape: boolean;
  isChart: boolean;
  isFontwork: boolean;
  shapeText: ShapeTextMode | null;
  isFloating: boolean;
  wrap: WrapKind | null;
}
