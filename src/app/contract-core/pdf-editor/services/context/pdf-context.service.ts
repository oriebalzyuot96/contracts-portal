import { Injectable, signal } from '@angular/core';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { TextStyle } from '../../types/properties-text-style.types';
import type { DetectedField } from '../../models/detected-field.model';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { ALL_PDF_EDITOR_FEATURES } from '../../constants/features.constants';
import { PdfEditorFeatures } from '../../models/features-pdf-editor-features.model';
import type { PdfMenuAction } from '../../types/menu-pdf-menu-action.types';
import type { PdfMenuRecipient } from '../../models/menu-pdf-menu-recipient.model';
import type { PdfFieldMenuToggle } from '../../models/menu-pdf-field-toggle.model';
import type { PdfMenuState } from '../../models/menu-pdf-menu-state.model';
import type { PageEdit } from '../../types/page-ops-page-edit.types';
import type { DocumentVersion } from '../../models/tools-document-version.model';
import { CanvasBackground } from '../../types/layout-canvas-background.types';
import { DEFAULT_GRID_STEP_MM } from '../../constants/layout.constants';
import { type GridStepMm } from '../../types/layout-grid-step-mm.types';
import { type GuideAxis } from '../../types/layout-guide-axis.types';
import { type RulerGuides } from '../../models/layout-ruler-guides.model';
import { type ApprovalInlineTextEntry } from '../../types/approval-inline-text-entry.types';

/** What every page layer of one editor needs from the editor around it. */
@Injectable()
export class PdfEditorContext {
  readonly isApproval = signal(false);
  /** Set by an approval host that lets the signer type text fields on the page. */
  readonly inlineTextEntry = signal<ApprovalInlineTextEntry | null>(null);
  readonly isView = signal(false);
  readonly isFullscreen = signal(false);
  readonly lang = signal('en');
  /** The shown document's file name, without its extension; empty when the screen does not give one. */
  readonly fileName = signal('');
  /** Fields are being placed: not viewing, signing, reviewing or presenting. */
  readonly editing = signal(false);
  /** The tools in force: the environment switches, narrowed when the host owns the fields. */
  readonly features = signal<PdfEditorFeatures>(ALL_PDF_EDITOR_FEATURES);
  readonly grid = signal(false);
  /** The screen can change the PDF's pages here (placing fields with page edits). */
  readonly pageEditsOffered = signal(false);
  /** The grid spacing, measured like the rulers from each page's top-left corner. */
  readonly gridStepMm = signal<GridStepMm>(DEFAULT_GRID_STEP_MM);
  /** While the grid shows, dragged fields land on it. */
  readonly snapToGrid = signal(true);
  /** The rulers show, and with them the guides and their snapping. */
  readonly rulers = signal(false);
  /** Guides dragged out of the rulers, per page (0-based), in PDF points. */
  readonly rulerGuides = signal<ReadonlyMap<number, RulerGuides>>(new Map());
  /** A guide being dragged out of a ruler, shown before it is dropped. */
  readonly guideDraft = signal<{ page: number; axis: GuideAxis; at: number } | null>(null);
  /** Why inserting pages failed (a translation key), shown under the + until dismissed. */
  readonly insertError = signal<string | null>(null);
  /** The keyboard shortcuts panel. */
  readonly shortcutsOpen = signal(false);
  /** The text style picked up by the format painter; the next field clicked gets it. */
  readonly painter = signal<TextStyle | null>(null);
  /** Fields the document text suggests, waiting for the person to add or dismiss them. */
  readonly suggestions = signal<readonly DetectedField[]>([]);
  /** The colour of the recipient detected fields will be added for; null uses the brand colour. */
  readonly detectColor = signal<string | null>(null);
  /** The suggestion the detection bar is pointing at, highlighted on the page. */
  readonly suggestionCursor = signal(-1);
  /** "Later": the suggestions stay, hidden, until Detect fields is pressed again. */
  readonly suggestionsHidden = signal(false);
  /** Detected fields being added: how many of this batch are done. Null when idle. */
  readonly suggestionProgress = signal<{ done: number; total: number } | null>(null);
  /** The last batch's outcome: fields added, and suggestions dropped because the rules refuse them. */
  readonly suggestionResult = signal<{ added: number; removed: number } | null>(null);
  /** The id of the field whose properties panel is open. */
  readonly properties = signal<string | null>(null);
  readonly menu = signal<PdfMenuState | null>(null);
  /** Draw mode: dragging on an empty spot of a page draws a new field instead of selecting. */
  readonly drawMode = signal(false);
  /** The field type a screen asked to draw (a `FieldType` value); a drawn box then adds it without asking. */
  readonly drawType = signal<string | null>(null);
  /** The field type picked on a touch screen: the next tap on a page places it there. */
  readonly tapType = signal<string | null>(null);
  /** Where a drawn field goes: its own page, every page, or a page range such as "2-10, 15". */
  readonly drawScope = signal<{ mode: 'page' | 'all' | 'range'; range: string }>({
    mode: 'page',
    range: '',
  });
  /** The page a field drag started on, while it lasts: its layer stays mounted, no long-press menu. */
  readonly dragging = signal<number | null>(null);
  /** Field types the screen lets the current recipient add (its palette); null offers every type. */
  readonly addableTypes = signal<ReadonlySet<string> | null>(null);
  /** Recipients the menu can switch to for adding fields; null when the screen offers no switch. */
  readonly recipients = signal<readonly PdfMenuRecipient[] | null>(null);
  /** The screen owns the fields, so copies are made one at a time through it. */
  readonly hostOwned = signal(false);
  /** The exact size and position panel, open on one field near where its menu was. */
  readonly sizePanel = signal<{ id: string; x: number; y: number } | null>(null);
  /** The "repeat on pages" panel, open on one field near where its menu was. */
  readonly repeatPanel = signal<{ id: string; x: number; y: number } | null>(null);
  /** The list of every field beside the pages. */
  readonly fieldsListOpen = signal(false);
  /** The numbered Tab order is shown on the pages and in the fields list. */
  readonly tabOrderOn = signal(false);
  /** The "Add fields by phrase" dialog. */
  readonly anchorFieldsOpen = signal(false);
  /** Word's Watermark or Page Number dialog, for every page. */
  /** How fields are resized: the corner grip, or round handles on every side and corner. */
  readonly resizeHandles = signal<'corner' | 'circles'>('circles');
  /** What is behind the pages (white by default). */
  readonly canvasBackground = signal<CanvasBackground>('grey');
  /** How round field corners are, in pixels. */
  readonly fieldRadius = signal(3);
  /** The right-click menu also offers editing the PDF's text (the screen allows it). */
  readonly textMenu = signal(false);
  /** Versions of the document kept while editing, newest first. */
  readonly versions = signal<readonly DocumentVersion[]>([]);
  /** A short message about an outcome (optimised, restored), shown for a few seconds. */
  readonly notice = signal<string | null>(null);
  /** The document tools panel: bookmarks, versions, compare, extract pages, comments. */
  readonly toolsPanel = signal<
    'bookmarks' | 'versions' | 'compare' | 'extract' | 'comments' | null
  >(null);
  /** Lines the open document has that the compared file does not, per page (0-based), in PDF points. */
  readonly compareMarks = signal<ReadonlyMap<number, readonly PdfRect[]>>(new Map());
  /** Asking before a page with fields is deleted, or choosing a signatures page sample. */
  readonly pagePanel = signal<
    | { mode: 'delete'; page: number; fields: number }
    | { mode: 'flatten'; page: number }
    | { mode: 'signatures'; recipients: number; at?: number }
    | null
  >(null);

  /** The Rotate dialog: direction and which pages. */
  readonly rotatePanel = signal(false);
  /** The full-area grid of every page. */
  readonly pageGridOpen = signal(false);

  highlightColor: (field: FieldInterfaceNew) => string | undefined = () => undefined;
  showsGear: (field: FieldInterfaceNew) => boolean = () => false;
  select: (field: FieldInterfaceNew) => void = () => {};
  toggleSelected: (field: FieldInterfaceNew) => void = () => {};
  paint: (field: FieldInterfaceNew) => void = () => {};
  acceptSuggestions: (found: readonly DetectedField[]) => void = () => {};
  approvalPress: (field: FieldInterfaceNew) => void = () => {};
  /** Signing: the field's edit button, which opens its editor even where a tap fills it. */
  approvalEdit: (field: FieldInterfaceNew) => void = field => this.approvalPress(field);
  /** Signing: the field the signer picked to move or resize; it shows its handles and toolbar. */
  readonly arrangeId = signal<string | null>(null);
  /** Signing: the fields the signer moved or resized, which can be put back. */
  readonly arranged = signal<ReadonlySet<string>>(new Set());
  /** Signing: moves or resizes a field on screen; null puts it back where the sender placed it. */
  /** `page` is the page the signer dropped the field on; left out, the field stays on its page. */
  signerArrange: (id: string, rect: PdfRect | null) => void = () => {};
  /** While true every field of the signer is marked the way pointing at one marks it. */
  readonly highlightAll = signal(false);
  /** While true the signer's fields still empty get their own mark; it wins over highlightAll. */
  readonly highlightEmpty = signal(false);
  requestDelete: (field: FieldInterfaceNew) => void = () => {};
  openProperties: (field: FieldInterfaceNew) => void = () => {};
  requestSettings: (field: FieldInterfaceNew) => void = () => {};
  edited: () => void = () => {};
  runMenuAction: (action: PdfMenuAction, menu: PdfMenuState) => void = () => {};
  pickRecipient: (key: string) => void = () => {};
  hasFormat: (field: FieldInterfaceNew) => boolean = () => false;
  /** Whether Lock / Unlock may act on the field (another party's field cannot be unlocked). */
  canToggleLock: (field: FieldInterfaceNew) => boolean = () => true;
  /** Why a typed box cannot be applied (a translation key), or null when it can. */
  checkGeometry: (id: string, box: PdfRect) => string | null = () => null;
  applyGeometry: (id: string, box: PdfRect) => void = () => {};
  /** Whether the field can be repeated on other pages here. */
  canRepeat: (field: FieldInterfaceNew) => boolean = () => false;
  /** Places copies of the field on these pages (0-based), its own page excluded. */
  repeatOnPages: (id: string, pages: readonly number[]) => void = () => {};
  /** Recipients the field can be moved to, the one it belongs to left out. */
  moveTargets: (field: FieldInterfaceNew) => readonly PdfMenuRecipient[] | null = () => null;
  /** The screen's yes/no settings of a field, for its menu. */
  fieldToggles: (field: FieldInterfaceNew) => readonly PdfFieldMenuToggle[] = () => [];
  /** The screen's one-per-page rule refuses this type on this page for the current recipient. */
  typeLimitedOnPage: (type: string, page: number) => boolean = () => false;
  moveToRecipient: (field: FieldInterfaceNew, key: string) => void = () => {};
  /** The recipient a field belongs to, among the screen's recipients; null when none matches. */
  recipientOf: (field: FieldInterfaceNew) => PdfMenuRecipient | null = () => null;
  /** Selects the field and scrolls it into view, as clicking it in the fields list does. */
  revealField: (field: FieldInterfaceNew) => void = () => {};
  /** Inserts after page `after` (0-based): a blank page, a signatures page, or another PDF's pages. */
  insertPages: (after: number, what: 'blank' | 'signatures' | 'pdf', file?: File) => void =
    () => {};
  /** Changes the pages of the open PDF; `confirmed` skips asking again. */
  editPages: (edit: PageEdit, confirmed?: boolean) => Promise<boolean> = async () => false;
  /** Makes several page edits one after another as one undo step; false when one of them fails. */
  editPagesBatch: (edits: readonly PageEdit[]) => Promise<boolean> = async () => false;
  /** Forgets every undo step and earlier version, once content has been removed for good. */
  clearUndoHistory: () => void = () => {};
  /** Shows a short message (a translation key) for a few seconds. */
  notify: (key: string) => void = () => {};
}
