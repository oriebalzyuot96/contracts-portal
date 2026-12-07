import { inject, Injectable, signal } from '@angular/core';
import { hasCoverPage, insertCoverPage, removeCoverPage } from '../../../engine/cover-page';
import type { Editor } from '../../../engine/editor';
import { FIELD_META, FieldType, QUICK_ADD_TYPES } from '../../../engine/fields';
import {
  applyHeaderFooterDesign,
  hasPageNumbers,
  insertPageNumbers,
  NumberFormat,
  NumberPlace,
  PartDesign,
  PartKind,
  removeHeaderFooter,
  removePageNumbers,
} from '../../../engine/header-footer-designs';
import { DiagramKind, insertDesignedTextBox, insertDiagram, TextBoxDesign } from '../../../engine/insert-shapes';
import { applyLinkSpec, LinkSpec } from '../../../engine/link-edit';
import { typedLink } from '../../../engine/safe';
import { COVER_PAGES } from '../../../shared/constants/gallery-covers.constants';
import { INSERT_ICONS, INSERT_ICONS_FOLDER } from '../../../shared/constants/insert-icons.constants';
import { Cue } from '../../enums/cue.enum';
import { InsertAction, InsertDialog } from '../../enums/editor-action.enum';
import { InsertSection } from '../../enums/insert-gallery.enum';
import { captureScreen, recolourSvg, svgToPng } from '../../utils/picture-capture.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { GalleryService } from '../gallery/gallery.service';
import { ObjectCommandsService } from '../object-commands/object-commands.service';
import { SoundService } from '../sound/sound.service';

const MENU_SECTIONS: Partial<Record<string, InsertSection>> = {
  [InsertAction.CoverPage]: InsertSection.Cover,
  [InsertAction.HeaderGallery]: InsertSection.Header,
  [InsertAction.FooterGallery]: InsertSection.Footer,
  [InsertAction.PageNumberGallery]: InsertSection.PageNumber,
  [InsertAction.TextBoxGallery]: InsertSection.TextBox,
  [InsertAction.Icons]: InsertSection.Icons,
  [InsertAction.Diagram]: InsertSection.Diagram,
  [InsertAction.SignatureField]: InsertSection.Signature,
  [InsertAction.QuickParts]: InsertSection.QuickParts,
};

/** Side of an inserted icon on the page, and of the PNG drawn for it, in pixels. */
const ICON_PAGE_PX = 48;
const ICON_PNG_PX = 384;

/**
 * The Insert tab's galleries: cover pages, designed headers and footers, page numbers, text boxes,
 * icons, diagrams, a screen capture, signature fields and the saved quick parts. Everything goes
 * in as one undo step, in the language and colour theme chosen in the ready-made content gallery.
 */
@Injectable()
export class InsertGalleryService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly objects = inject(ObjectCommandsService);
  readonly gallery = inject(GalleryService);

  readonly section = signal(InsertSection.Cover);
  readonly covers = COVER_PAGES;
  readonly icons = INSERT_ICONS;
  readonly fieldTypes = QUICK_ADD_TYPES;
  /** Replaced in specs: the browser's screen capture and the SVG rasteriser need a real browser. */
  capture = captureScreen;
  rasterise = svgToPng;
  loadIcon = (path: string): Promise<string> =>
    fetch(path).then(r => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));

  hasCover(): boolean {
    return !!this.session.editor && hasCoverPage(this.session.editor);
  }

  hasNumbers(): boolean {
    return !!this.session.editor && hasPageNumbers(this.session.editor);
  }

  open(section: InsertSection): void {
    if (!this.session.editor || this.session.refuseReadOnly()) return;
    this.section.set(section);
    this.session.insertDialog.set(InsertDialog.InsertGallery);
  }

  /** The Insert menu's gallery entries; true when the action was one of them. */
  action(action: string): boolean {
    const section = MENU_SECTIONS[action];
    if (section) this.open(section);
    else if (action === InsertAction.Screenshot) void this.insertScreenshot();
    else if (action === InsertAction.LinkDialog) this.openLink();
    else return false;
    return true;
  }

  /** Opens the Link dialog on the selection, or on the link at the caret. */
  openLink(): void {
    if (!this.canInsert()) return;
    this.session.linkOpen.set(false);
    this.session.insertDialog.set(InsertDialog.Link);
  }

  openTableGrid(): void {
    if (this.canInsert()) this.session.insertDialog.set(InsertDialog.TableGrid);
  }

  private canInsert(): boolean {
    return !!this.session.editor && !this.session.refuseReadOnly() && !this.session.untracked();
  }

  /** Runs a change that edits whole stories: the header or footer being edited is left first. */
  private fromBody(change: (e: Editor) => boolean): boolean {
    if (!this.canInsert()) return false;
    if (this.session.editor?.story) this.session.view?.exitStory();
    let done = false;
    this.session.run(e => (done = change(e)));
    if (done) this.sound.play(Cue.Pop);
    return done;
  }

  insertCover(id: string): boolean {
    const page = COVER_PAGES.find(c => c.id === id);
    const view = this.session.view;
    if (!page || !view) return false;
    const [theme, lang] = [this.gallery.theme(), this.gallery.lang()];
    return this.fromBody(e => insertCoverPage(e, page, theme, lang, view.pageOf));
  }

  removeCover(): void {
    if (!this.fromBody(e => removeCoverPage(e))) this.feedback.info('WORD_EDITOR_INSERT_NO_COVER');
  }

  applyPartDesign(kind: PartKind, design: PartDesign): boolean {
    const [theme, lang] = [this.gallery.theme(), this.gallery.lang()];
    return this.fromBody(e => applyHeaderFooterDesign(e, kind, design, theme, lang));
  }

  removePart(kind: PartKind): void {
    if (!this.fromBody(e => removeHeaderFooter(e, kind)))
      this.feedback.info(kind === 'header' ? 'WORD_EDITOR_INSERT_NO_HEADER' : 'WORD_EDITOR_INSERT_NO_FOOTER');
  }

  insertPageNumbers(kind: PartKind, place: NumberPlace, format: NumberFormat): boolean {
    const lang = this.gallery.lang();
    return this.fromBody(e => insertPageNumbers(e, kind, place, format, lang));
  }

  removePageNumbers(): void {
    if (!this.fromBody(e => removePageNumbers(e))) this.feedback.info('WORD_EDITOR_INSERT_NO_PAGE_NUMBERS');
  }

  insertTextBox(design: TextBoxDesign): boolean {
    if (!this.canInsert()) return false;
    const [theme, lang] = [this.gallery.theme(), this.gallery.lang()];
    this.session.run(e => this.session.view?.selectObject(insertDesignedTextBox(e, design, theme, lang)));
    this.sound.play(Cue.Pop);
    return true;
  }

  insertDiagram(kind: DiagramKind): boolean {
    if (!this.canInsert()) return false;
    const [theme, lang] = [this.gallery.theme(), this.gallery.lang()];
    this.session.run(e => this.session.view?.selectObject(insertDiagram(e, kind, theme, lang)));
    this.sound.play(Cue.Pop);
    return true;
  }

  /** Inserts a library icon in the theme colour as a picture in line with the text. */
  async insertIcon(file: string): Promise<boolean> {
    const icon = INSERT_ICONS.find(i => i.file === file);
    if (!icon || !this.canInsert()) return false;
    const lang = this.gallery.lang();
    try {
      const svg = recolourSvg(await this.loadIcon(`${INSERT_ICONS_FOLDER}${icon.file}.svg`), this.gallery.theme().primary);
      const png = await this.rasterise(svg, ICON_PNG_PX);
      return await this.objects.insertImage(png, {
        name: `${icon.file}.png`,
        size: { w: ICON_PAGE_PX, h: ICON_PAGE_PX },
        alt: icon.name[lang],
      });
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_IMAGE');
      return false;
    }
  }

  /** Word's Insert > Screenshot: the screen, window or tab chosen in the browser's own chooser goes in as a picture. */
  async insertScreenshot(): Promise<boolean> {
    if (!this.canInsert()) return false;
    const shot = await this.capture();
    if (shot === 'unsupported') {
      this.feedback.info('WORD_EDITOR_INSERT_SCREENSHOT_UNSUPPORTED');
      return false;
    }
    if (shot === 'cancelled') return false;
    return this.objects.insertImage(shot.blob, { name: 'screenshot.png' });
  }

  /** Adds a signing field (signature, initials, date, stamp…) at the caret, for a signer to fill. */
  insertSignatureField(type: FieldType): boolean {
    if (!this.session.features.signatures() || !(type in FIELD_META) || !this.canInsert()) return false;
    const field = this.session.view?.addFieldAtCaret(type);
    if (field) this.sound.play(Cue.Pop);
    return !!field;
  }

  /** The Link dialog's result; an address that is not a web, mail or phone address is refused. */
  applyLink(spec: LinkSpec): boolean {
    if (!this.canInsert()) return false;
    const url = spec.anchor || spec.heading !== undefined ? '' : typedLink(spec.url);
    if (url === null) {
      this.feedback.info('WORD_EDITOR_ERR_LINK_UNSAFE');
      return false;
    }
    let done = false;
    this.session.run(e => (done = applyLinkSpec(e, { ...spec, url })));
    if (!done) this.feedback.info('WORD_EDITOR_LINK_ONE_PARAGRAPH');
    return done;
  }
}
