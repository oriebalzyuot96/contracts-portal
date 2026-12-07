import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { Editor, ObjectRef } from '../../../engine/editor';
import type { Paragraph } from '../../../engine/model';
import { alignedPositions, AlignMode } from '../../../engine/object-align';
import { withObjectHidden, withObjectName } from '../../../engine/object-names';
import { WrapKind } from '../../../engine/objects.enum';
import { PageGeometry, readSectionLayout, TWIPS_PER_CM } from '../../../engine/page-setup';
import { ColumnPreset, DEFAULT_COLUMN_SPACE, readSectionColumns, SectionColumns, sectionTextWidth, withSectionColumns } from '../../../engine/section-columns';
import { paragraphText } from '../../../engine/model';
import { hyphenPoints } from '../../../engine/text-fit';
import { withWrapPoints, WrapPoint, WrapPointsEditor, wrapPointsOf } from '../../../engine/wrap-points';
import { normal, Rect } from '../../../engine/xform';
import { child, make, withProp } from '../../../engine/xml';
import { MARGINS_CM, PAPER_CM } from '../../../shared/constants/page-setup.constants';
import { BreakChoice, ColumnsChoice, LineNumbersChoice, PagePosition, ParagraphBox } from '../../enums/layout-tools.enum';
import { MarginPreset, PageOrientation, PageSetupScope, PaperSize } from '../../enums/page-setup.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { PageSetupService } from '../page-setup/page-setup.service';
import { HyphenationValues, LayoutState } from '../../models/layout-tools.models';

const TWIPS_PER_PX = 15;
const TWIPS_PER_PT = 20;
/** Sizes within this many twips are the same paper or margin, so rounded files still match a preset. */
const SAME_TWIPS = 12;
const near = (a: number, b: number) => Math.abs(a - b) <= SAME_TWIPS;
const twips = (cm: number) => cm * TWIPS_PER_CM;
const round2 = (n: number) => Math.round(n * 100) / 100;

const COLUMN_PRESETS: Partial<Record<ColumnsChoice, { count: number; preset: ColumnPreset }>> = {
  [ColumnsChoice.One]: { count: 1, preset: 'equal' },
  [ColumnsChoice.Two]: { count: 2, preset: 'equal' },
  [ColumnsChoice.Three]: { count: 3, preset: 'equal' },
  [ColumnsChoice.Left]: { count: 2, preset: 'left' },
  [ColumnsChoice.Right]: { count: 2, preset: 'right' },
};

const POSITION_MODES: Record<PagePosition, [AlignMode, AlignMode]> = {
  [PagePosition.TopLeft]: [AlignMode.Left, AlignMode.Top],
  [PagePosition.TopCenter]: [AlignMode.Center, AlignMode.Top],
  [PagePosition.TopRight]: [AlignMode.Right, AlignMode.Top],
  [PagePosition.MiddleLeft]: [AlignMode.Left, AlignMode.Middle],
  [PagePosition.MiddleCenter]: [AlignMode.Center, AlignMode.Middle],
  [PagePosition.MiddleRight]: [AlignMode.Right, AlignMode.Middle],
  [PagePosition.BottomLeft]: [AlignMode.Left, AlignMode.Bottom],
  [PagePosition.BottomCenter]: [AlignMode.Center, AlignMode.Bottom],
  [PagePosition.BottomRight]: [AlignMode.Right, AlignMode.Bottom],
};

const MIN_ZONE_CM = 0.1;
const LATIN_WORD = /[A-Za-z]{6,}/g;

const EMPTY: LayoutState = {
  margins: MarginPreset.Custom, orientation: PageOrientation.Portrait, paper: PaperSize.Custom, columns: '', columnLine: false,
  lineNumbers: 'none', suppressed: false, start: 0, end: 0, before: 0, after: 0,
};

/**
 * Word's Layout tab without the dialog: the Margins, Orientation, Size and Columns galleries, Breaks,
 * Line Numbers and the indent and spacing boxes, each applied to the section or paragraphs at the
 * caret as one undo step; and Position, Align to Margin and a typed rotation for the selected object.
 */
@Injectable()
export class LayoutToolsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly pageSetup = inject(PageSetupService);

  /** Align commands place a single object inside the margins instead of on the whole page. */
  readonly alignToMargin = signal(false);
  /** The indent and spacing boxes are shown under the toolbar. */
  readonly boxesOpen = signal(false);
  readonly columnsOpen = signal(false);
  readonly hyphenationOpen = signal(false);

  readonly state = computed<LayoutState>(() => {
    this.session.caretTick();
    this.session.docTick();
    const ed = this.session.editor;
    if (!ed) return EMPTY;
    const source = this.section(ed);
    const sect = this.sectPr(ed, source);
    const g = ed.pageGeometry(source);
    const mirror = ed.pageOptions().mirrorMargins;
    const [w, h] = [Math.min(g.width, g.height), Math.max(g.width, g.height)];
    const paper = Object.entries(PAPER_CM).find(([, s]) => near(twips(s.width), w) && near(twips(s.height), h))?.[0] as PaperSize | undefined;
    const margins = Object.entries(MARGINS_CM).find(
      ([key, m]) => near(twips(m[0]), g.top) && near(twips(m[1]), g.bottom) && near(twips(m[2]), g.left) && near(twips(m[3]), g.right) && (key === MarginPreset.Mirrored) === mirror,
    )?.[0] as MarginPreset | undefined;
    const cols = readSectionColumns(sect);
    const columns = cols.preset !== 'equal' ? (cols.preset as ColumnsChoice) : cols.count <= 3 ? (String(cols.count) as ColumnsChoice) : '';
    const f = ed.paragraphFormat();
    return {
      margins: margins ?? MarginPreset.Custom,
      orientation: g.width > g.height ? PageOrientation.Landscape : PageOrientation.Portrait,
      paper: paper ?? PaperSize.Custom,
      columns,
      columnLine: cols.line,
      lineNumbers: readSectionLayout(sect).lineNumbers,
      suppressed: !!ed.doc.styles.para(ed.currentPara().pPr).noLineNumbers,
      start: round2(f.start / TWIPS_PER_CM),
      end: round2(f.end / TWIPS_PER_CM),
      before: round2(f.before / TWIPS_PER_PT),
      after: round2(f.after / TWIPS_PER_PT),
    };
  });

  setMargins(preset: MarginPreset): void {
    if (preset === MarginPreset.Custom) return this.pageSetup.show();
    const [top, bottom, start, end] = MARGINS_CM[preset];
    const mirror = preset === MarginPreset.Mirrored;
    this.onSection((e, source) => {
      const g = e.pageGeometry(source);
      // Mirrored margins are inside and outside, which w:left and w:right hold whatever the direction.
      const next = { ...g, top: twips(top), bottom: twips(bottom), left: twips(start), right: twips(end) };
      e.group(() => {
        e.setPageGeometry([source], next);
        e.setPageOptions({ ...e.pageOptions(), mirrorMargins: mirror });
      });
    });
  }

  setOrientation(o: PageOrientation): void {
    const landscape = o === PageOrientation.Landscape;
    this.onSection((e, source) => {
      const g = e.pageGeometry(source);
      if (g.width > g.height === landscape) return;
      this.resize(e, source, { ...g, width: g.height, height: g.width, landscape });
    });
  }

  setPaper(size: PaperSize): void {
    if (size === PaperSize.Custom) return this.pageSetup.show();
    const s = PAPER_CM[size];
    this.onSection((e, source) => {
      const g = e.pageGeometry(source);
      const landscape = g.width > g.height;
      const [w, h] = landscape ? [s.height, s.width] : [s.width, s.height];
      this.resize(e, source, { ...g, width: twips(w), height: twips(h), landscape });
    });
  }

  setColumns(choice: ColumnsChoice): void {
    if (choice === ColumnsChoice.More) return this.openColumns();
    this.onSection((e, source) => {
      const now = readSectionColumns(this.sectPr(e, source));
      const preset = COLUMN_PRESETS[choice];
      // The line needs columns to stand between: on a single column it also makes two.
      const next: SectionColumns = preset
        ? { ...now, ...preset, space: now.space || DEFAULT_COLUMN_SPACE }
        : { ...now, count: Math.max(2, now.count), line: !now.line };
      e.updateSections([source], (sect) => withSectionColumns(sect, next, sectionTextWidth(sect)));
    });
  }

  /** The columns of the caret's section, for the Columns dialog. */
  columns(): SectionColumns {
    const ed = this.session.editor;
    return readSectionColumns(ed ? this.sectPr(ed, this.section(ed)) : null);
  }

  applyColumns(c: SectionColumns): void {
    this.onSection((e, source) => e.updateSections([source], (sect) => withSectionColumns(sect, c, sectionTextWidth(sect))));
  }

  private openColumns(): void {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_PAGE_SETUP_BODY_ONLY');
    this.columnsOpen.set(true);
  }

  /** Hyphenation Options: the zone is in centimetres here and in pixels in the document. */
  hyphenation(): HyphenationValues {
    const h = this.session.doc?.hyphenation ?? { auto: false, zone: 24, limit: 0, caps: true };
    return { auto: h.auto, caps: h.caps, limit: h.limit, zoneCm: round2((h.zone * TWIPS_PER_PX) / TWIPS_PER_CM) };
  }

  openHyphenation(): void {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.hyphenationOpen.set(true);
  }

  applyHyphenation(v: HyphenationValues): void {
    const zone = Math.max(MIN_ZONE_CM, v.zoneCm) * TWIPS_PER_CM / TWIPS_PER_PX;
    this.session.run((e) => e.setHyphenation({ auto: v.auto, caps: v.caps, limit: Math.max(0, Math.round(v.limit)), zone }));
  }

  /**
   * Manual hyphenation: optional hyphens at the syllable breaks of the long words in the selection,
   * or in the caret's paragraph. They show only where a word then breaks at the end of a line.
   */
  manualHyphenation(): void {
    let added = 0;
    this.session.run((e) => {
      const [from, to] = e.ordered();
      const list = e.paragraphs();
      const first = list.findIndex((p) => p.id === from.pid);
      const last = list.findIndex((p) => p.id === to.pid);
      if (first < 0 || last < first) return;
      const spots: { pid: number; off: number }[] = [];
      for (let i = first; i <= last; i++) {
        const text = paragraphText(list[i]);
        const start = e.collapsed || i > first ? 0 : from.off;
        const end = e.collapsed || i < last ? text.length : to.off;
        for (const m of text.matchAll(LATIN_WORD)) {
          if (m.index < start || m.index + m[0].length > end) continue;
          for (const at of hyphenPoints(m[0])) spots.push({ pid: list[i].id, off: m.index + at });
        }
      }
      added = spots.length;
      if (!added) return;
      // From the end back, so the offsets still to come stay where they were counted.
      e.group(() => {
        for (const spot of spots.reverse()) {
          e.setSelection(spot);
          e.insertSoftHyphen();
        }
      });
    });
    this.feedback.info(added ? 'WORD_EDITOR_MSG_HYPHENS_ADDED' : 'WORD_EDITOR_MSG_HYPHENS_NONE', { n: added });
  }

  insertBreak(choice: BreakChoice): void {
    const section = choice !== BreakChoice.Page && choice !== BreakChoice.Column && choice !== BreakChoice.TextWrapping;
    if (section && this.session.untracked()) return;
    let done = true;
    this.session.run((e) => {
      if (choice === BreakChoice.Page) done = e.insertPageBreak();
      else if (choice === BreakChoice.Column) done = e.insertColumnBreak();
      else if (choice === BreakChoice.TextWrapping) done = e.insertWrapBreak();
      else done = e.insertSectionBreak(choice);
    });
    if (!done) this.feedback.info('WORD_EDITOR_MSG_PAGE_ACTION_REFUSED');
  }

  setLineNumbers(choice: LineNumbersChoice): void {
    if (choice === LineNumbersChoice.Options) return this.pageSetup.show();
    if (choice === LineNumbersChoice.Suppress) {
      const on = !this.state().suppressed;
      this.session.run((e) => e.applyPara((pPr) => withProp(pPr, 'pPr', 'suppressLineNumbers', on ? make('suppressLineNumbers') : null)));
      return;
    }
    this.onSection((e, source) => {
      const now = readSectionLayout(this.sectPr(e, source));
      if (now.lineNumbers !== choice) e.setSectionLayout([source], { ...now, lineNumbers: choice });
    });
  }

  /** One of the indent (centimetres) or spacing (points) boxes; text that is not a number is ignored. */
  setParagraphBox(box: ParagraphBox, text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const indent = box === ParagraphBox.Start || box === ParagraphBox.End;
    const value = indent ? n * TWIPS_PER_CM : Math.max(0, n) * TWIPS_PER_PT;
    this.session.run((e) => e.setParagraphFormat({ [box]: value }));
  }

  /** Aligns the selected objects; a single one goes to the page edge, or to the margin when that is chosen. */
  async align(mode: AlignMode): Promise<void> {
    const view = this.objectView();
    if (!view) return;
    const tools = view.objects;
    if (!this.alignToMargin() || tools.all.length !== 1) return tools.align(mode);
    await this.place(tools.all[0], [mode]);
  }

  /** Word's Position gallery: the object floats at one of nine places inside the margins, text square around it. */
  async position(to: PagePosition): Promise<void> {
    const view = this.objectView();
    const ref = view?.objects.primary;
    if (ref) await this.place(ref, POSITION_MODES[to], true);
  }

  /** The rotation of the selected objects in degrees, clockwise from upright. */
  rotation(): number {
    const { editor, view } = this.session;
    const ref = view?.selectedObject;
    return (ref && editor?.objectInfo(ref)?.xf.rot) || 0;
  }

  rotateTo(text: string): void {
    const deg = parseFloat(text.replace(',', '.'));
    const view = this.objectView();
    const ed = this.session.editor;
    if (!view || !ed || !Number.isFinite(deg)) return;
    const tools = view.objects;
    ed.beginObjectEdit();
    for (const r of tools.all) {
      const i = ed.objectInfo(r);
      if (i?.turnable) ed.turnObject(r, { ...i.xf, rot: normal(deg) }, false);
    }
    tools.draw();
    this.session.syncFormat();
  }

  /** The object whose wrap points are being edited on the page. */
  private readonly wrapRef = signal<ObjectRef | null>(null);
  readonly wrapEditing = computed(() => this.wrapRef() !== null);
  private wrapEditor: WrapPointsEditor | null = null;

  constructor() {
    // The outline is drawn on the page, which is drawn again after every change: follow it, and leave with the selection.
    effect(() => {
      this.session.caretTick();
      this.session.docTick();
      this.session.fieldTick();
      const selected = this.session.objectSelected();
      untracked(() => {
        if (!this.wrapRef() || this.wrapEditor?.busy) return;
        if (selected) this.mountWrapPoints();
        else this.stopWrapPoints();
      });
    });
  }

  /**
   * Word's Edit Wrap Points for the selected object, on and off. Wrap points belong to tight and
   * through wrapping, so an object wrapped another way becomes tight first.
   */
  async toggleWrapPoints(): Promise<void> {
    if (this.wrapRef()) return this.stopWrapPoints();
    const view = this.objectView();
    const ed = this.session.editor;
    const ref = view?.objects.primary;
    const b = ref && view?.objects.box(ref);
    if (!view || !ed || !ref || !b) return;
    const info = ed.objectInfo(ref);
    if (info?.kind !== 'anchor' || (info.wrapping !== 'tight' && info.wrapping !== 'through')) {
      await ed.wrapObject(ref, WrapKind.Tight, b.x, b.y);
      view.objects.draw();
      this.session.syncFormat();
    }
    this.wrapRef.set(ref);
    this.mountWrapPoints();
  }

  stopWrapPoints(): void {
    this.wrapEditor?.destroy();
    this.wrapEditor = null;
    this.wrapRef.set(null);
  }

  private mountWrapPoints(): void {
    this.wrapEditor?.destroy();
    this.wrapEditor = null;
    const { editor: ed, view } = this.session;
    const ref = this.wrapRef();
    const b = ref && view?.objects.box(ref);
    const info = ref && ed?.objectInfo(ref);
    const overlay = b?.pageEl.querySelector<HTMLElement>('.dx-overlay');
    if (!ref || !b || !overlay || info?.kind !== 'anchor') return this.wrapRef.set(null);
    this.wrapEditor = new WrapPointsEditor({
      overlay,
      pageEl: b.pageEl,
      box: { x: b.x, y: b.y, w: b.w, h: b.h },
      rot: info.xf.rot,
      points: wrapPointsOf(info.run, info.polygon),
      commit: (points) => this.commitWrapPoints(ref, points),
      exit: () => this.stopWrapPoints(),
    });
    this.wrapEditor.mount();
  }

  private commitWrapPoints(ref: ObjectRef, points: WrapPoint[]): void {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return this.stopWrapPoints();
    ed.editObjectRun(ref, (run) => withWrapPoints(run, points));
    this.session.view?.objects.draw();
    this.session.syncFormat();
    this.mountWrapPoints();
  }

  /** Selection Pane: the name an object is listed by; an empty name is refused. */
  renameObject(ref: ObjectRef, name: string): boolean {
    const text = name.trim();
    if (!text || !this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return false;
    this.session.editor.editObjectRun(ref, (run) => withObjectName(run, text));
    this.session.syncFormat();
    return true;
  }

  /** Selection Pane: shows or hides objects on the page, as one undo step; they stay in the document. */
  setObjectsHidden(refs: ObjectRef[], hidden: boolean): boolean {
    const ed = this.session.editor;
    if (!refs.length || !ed || this.session.refuseReadOnly() || this.session.untracked()) return false;
    ed.group(() => {
      for (const ref of refs) ed.editObjectRun(ref, (run) => withObjectHidden(run, hidden));
    });
    this.session.syncFormat();
    return true;
  }

  private async place(ref: ObjectRef, modes: AlignMode[], wrap = false): Promise<void> {
    const { editor: ed, view } = this.session;
    const box = view?.objects.box(ref);
    if (!ed || !view || !box) return;
    const g = ed.pageGeometry(ed.sectionSource(ref.pid));
    const px = (t: number) => t / TWIPS_PER_PX;
    const frame: Rect = { x: px(g.left), y: px(g.top), w: px(g.width - g.left - g.right), h: px(g.height - g.top - g.bottom) };
    let at = { x: box.x, y: box.y };
    for (const mode of modes) at = alignedPositions([{ ...box, ...at }], mode, frame)[0];
    const floating = ed.objectInfo(ref)?.kind === 'anchor';
    if (wrap || !floating) await ed.wrapObject(ref, WrapKind.Square, at.x, at.y);
    else {
      ed.beginObjectEdit();
      ed.moveObject(ref, at.x, at.y);
    }
    view.objects.draw();
    this.session.syncFormat();
    view.focus();
  }

  /** The view when an object is selected and may be changed. */
  private objectView() {
    const view = this.session.view;
    if (!view?.selectedObject || this.session.refuseReadOnly() || this.session.untracked()) return null;
    return view;
  }

  private section(ed: Editor): Paragraph | null {
    return ed.sectionSource(ed.sel.focus.pid);
  }

  private sectPr(ed: Editor, source: Paragraph | null): Element | null {
    return source ? child(source.pPr, 'sectPr') : ed.doc.finalSectPr;
  }

  /** Runs a change on the caret's section; page setup belongs to the body and cannot be a tracked change. */
  private onSection(change: (e: Editor, source: Paragraph | null) => void): void {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_PAGE_SETUP_BODY_ONLY');
    this.session.run((e) => change(e, this.section(e)));
  }

  private resize(e: Editor, source: Paragraph | null, g: PageGeometry): void {
    const outside = this.pageSetup.fieldsOutside(g, PageSetupScope.Section);
    e.setPageGeometry([source], g);
    if (outside) this.feedback.info('WORD_EDITOR_MSG_PAGE_SETUP_FIELDS_OUTSIDE', { n: outside });
  }
}
