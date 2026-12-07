import { inject, Injectable } from '@angular/core';
import type { ObjectRef } from '../../../engine/editor';
import { StackMove } from '../../../engine/editor.enum';
import type { Crop } from '../../../engine/model';
import type { ShapeLook, WrapKind } from '../../../engine/objects';
import { Cue } from '../../enums/cue.enum';
import { InsertDialog, ObjectAction, ShapeKind } from '../../enums/editor-action.enum';
import { pickFile } from '../../utils/pick-file.util';
import { baseName, downloadBlob } from '../../utils/download.util';
import { rasterToPng } from '../../utils/picture-capture.util';
import { pictureBlob, pictureExtension, pictureSize } from '../../utils/picture-file.util';
import type { PicturePlacement } from '../editor-commands/models/editor-commands.model';
import { EditorSessionService } from '../editor-session/editor-session.service';
import type { AlignMode } from '../../../engine/object-align';
import { FeedbackService } from '../feedback/feedback.service';
import { ReferencesService } from '../references/references.service';
import { WordOcrLoaderService } from '../ocr/word-ocr-loader.service';
import { OcrSourceKind } from '../../enums/ocr-source.enum';
import { ChartsService } from '../charts/charts.service';
import { FontworkService } from '../fontwork/fontwork.service';
import { SoundService } from '../sound/sound.service';

/** Inserted pictures take at most this share of the text width. */
const IMAGE_WIDTH_SHARE = 0.8;
const TWIPS_PER_PX = 15;
const SHAPE_TOP_PX = 200;
const SHAPE_HALF_WIDTH_PX = 110;
const IMAGE_TYPES = 'image/png,image/jpeg,image/gif,image/webp,image/bmp';

const STACK_MOVES: Partial<Record<string, StackMove>> = {
  [ObjectAction.BringForward]: StackMove.Forward,
  [ObjectAction.SendBackward]: StackMove.Backward,
  [ObjectAction.BringToFront]: StackMove.Front,
  [ObjectAction.SendToBack]: StackMove.Back,
};

/** Pictures, shapes and the commands on selected objects, each guarded by the mode. */
@Injectable()
export class ObjectCommandsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly references = inject(ReferencesService);
  private readonly charts = inject(ChartsService);
  private readonly fontwork = inject(FontworkService);
  private readonly wordOcr = inject(WordOcrLoaderService);

  /** Reads a picture's bytes, its own size and saves a file; a spec replaces them. */
  readPicture: (src: string) => Promise<Blob> = pictureBlob;
  measurePicture: (src: string) => Promise<{ width: number; height: number }> = pictureSize;
  saveFile: (blob: Blob, name: string) => void = downloadBlob;

  /** Saves the selected picture as a file, in the format it is stored in. */
  async savePicture(ref: ObjectRef | null): Promise<void> {
    const src = ref && this.session.editor?.objectInfo(ref)?.src;
    if (!src) return;
    try {
      const blob = await this.readPicture(src);
      this.saveFile(blob, `${baseName(this.session.fileName())}-picture.${pictureExtension(blob.type)}`);
      this.sound.play(Cue.Success);
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  /** Puts the selected picture back at its own size, as one undo step. */
  async originalSize(ref: ObjectRef | null): Promise<void> {
    const src = ref && this.session.editor?.objectInfo(ref)?.src;
    if (!ref || !src || this.session.refuseReadOnly() || this.session.untracked()) return;
    try {
      const { width, height } = await this.measurePicture(src);
      if (width > 0 && height > 0) this.session.run(e => {
        e.beginObjectEdit();
        e.resizeObject(ref, width, height);
      });
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  /** The Picture dialog's alt text and crop, as one undo step. */
  applyPictureLook(ref: ObjectRef, look: { alt?: string; crop?: Crop | null }) {
    if (this.session.untracked()) return;
    this.session.run(e => e.setPictureLook(ref, look));
  }

  applyShapeLook(ref: ObjectRef, look: ShapeLook) {
    if (this.session.untracked()) return;
    this.session.run(e => e.setShapeLook(ref, look));
  }

  /** Word's Shape Fill > Picture: the file joins the package and stretches over the shape. */
  async fillShapeWithPicture(ref: ObjectRef, file: File): Promise<void> {
    const { doc, editor } = this.session;
    if (!doc || !editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    try {
      const { relId, src } = await doc.addImage(file, file.name, editor.story);
      this.session.run(e => e.fillShapeWithPicture(ref, relId, src));
      this.session.view?.selectObject(ref);
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
    }
  }

  /** Moves the selected floating object, or `ref`, up or down the stack of objects. */
  arrange(move: StackMove, ref = this.session.view?.selectedObject ?? null): boolean {
    const { editor, view } = this.session;
    if (!editor || !view || !ref || this.session.refuseReadOnly() || this.session.untracked())
      return false;
    const moved = editor.arrangeObject(ref, move);
    if (moved) {
      view.selectObject(ref);
      this.session.syncFormat();
    }
    return moved;
  }

  /** Opens the Insert Picture dialog, with a chosen, dropped or pasted file or empty. */
  openInsertPicture(file: File | null, at: { x: number; y: number } | null = null): void {
    const { doc, editor } = this.session;
    if (!doc || !editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertPicture.set({ file, at });
  }

  /** The width of the page's text in pixels, which a new picture fits within. */
  textWidthPx(): number | null {
    const doc = this.session.doc;
    return doc ? doc.contentWidthTwips() / TWIPS_PER_PX : null;
  }

  /**
   * Adds a picture file to the package and inserts it at the caret as one undo step. Without a
   * size it shrinks to four fifths of the text width; with a wrap other than in line with text it
   * floats at `placement.at` (page pixels) or beside the caret. Returns whether it was inserted.
   */
  /** Inserts a curated GIPHY GIF at the caret, like Mashroo3Hub chat. */
  async insertGif(item: { url: string; label: string; id: string }): Promise<boolean> {
    try {
      const res = await fetch(item.url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const still = await rasterToPng(blob);
      const file = still
        ? new File([still], `giphy-${item.id}.png`, { type: 'image/png' })
        : new File([blob], `giphy-${item.id}.gif`, { type: blob.type || 'image/gif' });
      return this.insertImage(file, { alt: item.label, name: file.name });
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
      return false;
    }
  }

  async insertImage(file: Blob, placement: PicturePlacement = {}): Promise<boolean> {
    const { doc, editor } = this.session;
    if (!doc || !editor) return false;
    if (this.session.refuseReadOnly() || this.session.untracked()) return false;
    const name = placement.name ?? (file instanceof File ? file.name : 'picture.png');
    try {
      const { relId, src } = await doc.addImage(file, name, editor.story);
      let { w, h } = placement.size ?? { w: 0, h: 0 };
      if (!placement.size) {
        const bitmap = await createImageBitmap(file);
        const fit = Math.min(
          1,
          ((doc.contentWidthTwips() / TWIPS_PER_PX) * IMAGE_WIDTH_SHARE) / bitmap.width
        );
        w = bitmap.width * fit;
        h = bitmap.height * fit;
        bitmap.close();
      }
      const [{ imageRun, withWrap }, { withPictureLook }] = await Promise.all([
        import('../../../engine/object-make'),
        import('../../../engine/objects'),
      ]);
      let run = imageRun(relId, name, w, h);
      if (placement.alt?.trim()) run = withPictureLook(run, { alt: placement.alt });
      const wrap = placement.wrap ?? 'inline';
      if (wrap !== 'inline') {
        const at = placement.at ?? this.floatingSpot(w);
        run = withWrap(run, wrap, at.x, at.y);
      }
      const ref = editor.insertInlineObject(run, src, relId, w, h);
      this.sound.play(Cue.Pop);
      if (wrap !== 'inline') this.session.view?.selectObject(ref);
      this.session.focus();
      return true;
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
      return false;
    }
  }

  /** Beside the caret, kept on the page: where a floating picture goes when it was not dropped. */
  private floatingSpot(w: number): { x: number; y: number } {
    const view = this.session.view;
    const caret = view?.caretOnPage() ?? { x: SHAPE_HALF_WIDTH_PX, y: SHAPE_TOP_PX };
    const pageW = view ? (view.pageSizePt(view.currentPage()).width * 4) / 3 : caret.x + w;
    const rtl = !!this.session.fmt().rtl;
    return { x: Math.max(0, Math.min(caret.x - (rtl ? w : 0), pageW - w)), y: caret.y };
  }

  async insertShape(action: string) {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    if (this.session.refuseReadOnly() || this.session.untracked()) return;
    if (action === ShapeKind.Freeform) {
      this.session.insertDialog.set(InsertDialog.Freeform);
      return;
    }
    const textBox = action === ShapeKind.TextBox;
    const size = view.pageSizePt(view.currentPage());
    const geom = textBox ? ShapeKind.Rect : action;
    const x = (size.width * 4) / 3 / 2 - SHAPE_HALF_WIDTH_PX;
    const ref =
      action === ShapeKind.LineArrow
        ? await editor.insertShape(geom, textBox, x, SHAPE_TOP_PX, { tail: 'triangle' })
        : await editor.insertShape(geom, textBox, x, SHAPE_TOP_PX);
    view.selectObject(ref);
    this.sound.play(Cue.Pop);
    view.focus();
  }

  async setWrap(kind: WrapKind) {
    const { editor, view } = this.session;
    const ref = view?.selectedObject;
    if (!ref || !view || !editor || this.session.untracked()) return;
    const at = view.selectedPosition();
    await editor.wrapObject(ref, kind, at.x, at.y);
    view.focus();
  }

  removeSelected() {
    const { view } = this.session;
    if (view?.selectedObject && !this.session.untracked()) {
      view.objects.removeAll();
      this.sound.play(Cue.Remove);
      view.focus();
    }
  }

  /** Rotate, flip, group and ungroup on the selected objects, as Word's Arrange commands do. */
  async objectAction(action: string) {
    const { editor, view } = this.session;
    if (
      !editor ||
      !view?.selectedObject ||
      this.session.refuseReadOnly() ||
      this.session.untracked()
    )
      return;
    const tools = view.objects;
    if (action === ObjectAction.RotateRight || action === ObjectAction.RotateLeft)
      tools.turnBy(action === ObjectAction.RotateRight ? 90 : -90);
    else if (action === ObjectAction.FlipVertical || action === ObjectAction.FlipHorizontal)
      tools.flip(action === ObjectAction.FlipHorizontal);
    else if (action.startsWith('anchor:')) return tools.anchorTo(action.slice(7) as 'page' | 'paragraph' | 'character');
    else if (action.startsWith('align:')) return tools.align(action.slice(6) as AlignMode);
    else if (action === ObjectAction.Caption)
      return this.references.openCaption(view.selectedObject);
    else if (action === ObjectAction.SavePicture) return this.savePicture(view.selectedObject);
    else if (action === ObjectAction.OcrPicture) return this.wordOcr.request(OcrSourceKind.Picture);
    else if (action === ObjectAction.OriginalSize) return this.originalSize(view.selectedObject);
    else if (action === ObjectAction.Picture || action === ObjectAction.AltText) {
      if (view.selectedObject) this.session.pictureDialog.set(view.selectedObject);
      return;
    } else if (action === ObjectAction.ShapeText) {
      if (view.editShapeText(view.selectedObject)) this.session.syncFormat();
      return;
    } else if (action === ObjectAction.EditChart) {
      return this.charts.openEdit(view.selectedObject);
    } else if (action === ObjectAction.EditFontwork) {
      return this.fontwork.openEdit(view.selectedObject);
    } else if (action === ObjectAction.ShapeFormat) {
      this.session.shapeDialog.set(view.selectedObject);
      return;
    } else if (action === ObjectAction.FillPicture) {
      const ref = view.selectedObject;
      const file = await pickFile(IMAGE_TYPES);
      if (file) await this.fillShapeWithPicture(ref, file);
      return;
    } else if (action === ObjectAction.SelectionPane) {
      this.session.selectionPane.set(true);
      return;
    } else if (STACK_MOVES[action]) {
      this.arrange(STACK_MOVES[action]);
    } else if (action === ObjectAction.Delete) {
      tools.removeAll();
      this.sound.play(Cue.Remove);
    } else if (action === ObjectAction.Group) {
      const list = tools.all
        .map(ref => ({ ref, box: tools.box(ref) }))
        .filter(x => x.box)
        .map(x => ({ ref: x.ref, box: x.box! }));
      const group = await editor.groupObjects(list);
      if (group) {
        tools.setAll([group]);
        this.sound.play(Cue.Snap);
      } else this.feedback.info('WORD_EDITOR_MSG_GROUP_NEEDS');
    } else if (action === ObjectAction.Ungroup) {
      const ref = tools.primary!;
      const box = tools.box(ref);
      if (box) tools.setAll(await editor.ungroupObject(ref, box));
    }
    view.focus();
  }

  /** Word's Select Objects: while on, a drag on the page draws a box that selects floating objects. */
  toggleSelectObjects() {
    const view = this.session.view;
    if (!view) return;
    view.objects.selecting = !view.objects.selecting;
    this.session.selectingObjects.set(view.objects.selecting);
  }
}
