import { inject, Injectable } from '@angular/core';
import type { ObjectRef } from '../../../engine/editor';
import type { OcrLayout } from '../../../../ocr/models/ocr-layout.model';
import type { OcrWordShape } from '../../models/ocr-word-shape.model';
import { ocrWordShapes } from '../../utils/ocr-word-shapes.util';
import { EditorSessionService } from '../editor-session/editor-session.service';

const PX_PER_PT = 4 / 3;

/**
 * Brings the shapes recognised on a picture into the document as DrawingML shapes, joined by
 * connectors where lines linked them. A shape that holds text is a text box whose paragraph holds
 * that text as a plain run (never markup), right to left when the text is Arabic.
 */
@Injectable()
export class WordOcrShapesService {
  private readonly session = inject(EditorSessionService);

  /** Adds every shape of the layout where it was on the picture; each is its own undo step. */
  async insertAll(layout: OcrLayout): Promise<void> {
    const { editor, view } = this.session;
    if (!editor || !view || !layout.width) return;
    const scale = (view.pageSizePt(view.currentPage()).width * PX_PER_PT) / layout.width;
    for (const shape of ocrWordShapes(layout, scale)) await this.insertOne(shape);
  }

  private async insertOne(shape: OcrWordShape): Promise<void> {
    const editor = this.session.editor;
    if (!editor) return;
    const look = { fill: shape.fill, line: shape.line, lineWidthPt: shape.lineWidthPt, ...(shape.arrow ? { tail: 'triangle' } : {}) };
    const ref = await editor.insertShape(shape.geometry, !!shape.text, shape.x, shape.y, look);
    if (shape.text) this.fillText(ref, shape.text, !!shape.rightToLeft);
    editor.beginObjectEdit();
    editor.resizeObject(ref, shape.width, shape.height);
    this.flip(ref, shape);
  }

  private flip(ref: ObjectRef, shape: OcrWordShape): void {
    const editor = this.session.editor;
    const info = editor?.objectInfo(ref);
    if (!editor || !info?.turnable || (!shape.flipH && !shape.flipV)) return;
    editor.turnObject(ref, { ...info.xf, flipH: !!shape.flipH, flipV: !!shape.flipV }, false);
  }

  private fillText(ref: ObjectRef, text: string, rightToLeft: boolean): void {
    const editor = this.session.editor;
    const id = editor?.objectInfo(ref)?.shape?.id;
    if (!editor || id === undefined) return;
    const story = editor.story;
    const caret = { ...editor.sel.focus };
    editor.setStory('tb:' + id);
    editor.insertText(text, 'ocr');
    editor.setAlignment('center');
    if (rightToLeft) editor.setBidi(true);
    editor.setStory(story, caret);
  }
}
