import { computed, inject, Injectable, signal } from '@angular/core';
import {
  BindingEdge,
  paddedPageCount,
  SheetOrientation,
} from '@contract-core/pdf-library/impose';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { isRtlLanguage, yieldToUi } from '../../../editor-port/event-loop.util';
import { copyFileName } from '../../../editor-port/file-delivery.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { BOOKLET_LIBRARY } from '../../booklet-library.adapter';
import { bookletSides } from '../../booklet-order.util';
import { BookletRefusedError } from '../../booklet.error';
import type { BookletSettings, BookletSidePreview, BookletSourceFacts } from '../../../../types/booklet.types';
import { BookletBlockReason } from '../../../../enums/booklet-block-reason.enum';
import { BookletCheck } from '../../../../enums/booklet-check.enum';
import { BookletSheetSize } from '../../../../enums/booklet-sheet-size.enum';
import { BOOKLET_MAX_CREEP_MM, BOOKLET_PREVIEW_SIDES } from '../../../../constants/booklet-2.constants';

/**
 * Booklet settings for the open document, the sheets they print on, and writing the booklet as a
 * new file. The open document is never changed. The binding edge follows the document's reading
 * direction until the person picks one.
 */
@Injectable()
export class BookletService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly library = inject(BOOKLET_LIBRARY);
  private bindingChosen = false;
  private inspection = 0;

  readonly settings = signal<BookletSettings>({
    size: BookletSheetSize.A4,
    orientation: SheetOrientation.Landscape,
    binding: isRtlLanguage(this.host.lang()) ? BindingEdge.Right : BindingEdge.Left,
    creepMm: 0,
    foldMarks: true,
    cropMarks: false,
  });
  readonly facts = signal<BookletSourceFacts | null>(null);
  readonly check = signal<BookletCheck>(BookletCheck.Checking);
  readonly status = signal<TaskStatus>(TaskStatus.Idle);

  readonly blockedReason = computed<BookletBlockReason | null>(() => this.facts()?.blocked ?? null);
  /** The reading direction the document gave, when it gave one. */
  readonly detectedRightToLeft = computed(() => this.facts()?.rightToLeft ?? null);
  readonly pageCount = computed(() => this.facts()?.pageCount || this.host.pagesCount());
  readonly printedPages = computed(() => paddedPageCount(this.pageCount()));
  readonly sheetCount = computed(() => this.printedPages() / 4);
  readonly blankCount = computed(() => this.printedPages() - this.pageCount());
  readonly sides = computed<BookletSidePreview[]>(() =>
    bookletSides(this.pageCount(), this.settings().binding)
  );
  readonly previewSides = computed(() => this.sides().slice(0, BOOKLET_PREVIEW_SIDES));
  readonly hiddenSides = computed(() => Math.max(0, this.sides().length - BOOKLET_PREVIEW_SIDES));
  readonly canCreate = computed(
    () =>
      this.check() === BookletCheck.Ready &&
      this.pageCount() > 0 &&
      this.status() !== TaskStatus.Working
  );

  /** Reads the open file: whether a booklet can be made from it and which way it reads. */
  async inspect(): Promise<void> {
    const run = ++this.inspection;
    this.check.set(BookletCheck.Checking);
    let facts: BookletSourceFacts;
    try {
      const bytes = await this.host.documentBytes();
      facts = bytes
        ? await this.library.inspect(bytes)
        : { pageCount: 0, blocked: BookletBlockReason.Unreadable, rightToLeft: null };
    } catch {
      facts = { pageCount: 0, blocked: BookletBlockReason.Unreadable, rightToLeft: null };
    }
    if (run !== this.inspection) return;
    this.facts.set(facts);
    this.check.set(facts.blocked ? BookletCheck.Blocked : BookletCheck.Ready);
    if (!this.bindingChosen && facts.rightToLeft !== null) {
      const binding = facts.rightToLeft ? BindingEdge.Right : BindingEdge.Left;
      this.settings.update(current => ({ ...current, binding }));
    }
  }

  patch(change: Partial<BookletSettings>): void {
    if (change.binding !== undefined) this.bindingChosen = true;
    this.settings.update(current => {
      const next = { ...current, ...change };
      const creep = Number.isFinite(next.creepMm) ? next.creepMm : 0;
      return { ...next, creepMm: Math.min(BOOKLET_MAX_CREEP_MM, Math.max(0, creep)) };
    });
    if (this.status() !== TaskStatus.Working) this.status.set(TaskStatus.Idle);
  }

  /** Writes the booklet as a new file and hands it over; the open document is not changed. */
  async create(): Promise<boolean> {
    if (!this.canCreate()) return false;
    this.status.set(TaskStatus.Working);
    try {
      await yieldToUi();
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const out = await this.library.write(bytes, this.settings());
      this.host.saveFile(out, copyFileName(this.host.fileName(), 'booklet'));
      this.status.set(TaskStatus.Done);
      return true;
    } catch (error) {
      if (error instanceof BookletRefusedError) {
        this.facts.update(facts => ({
          pageCount: facts?.pageCount ?? 0,
          rightToLeft: facts?.rightToLeft ?? null,
          blocked: error.reason,
        }));
        this.check.set(BookletCheck.Blocked);
      }
      this.status.set(TaskStatus.Failed);
      return false;
    }
  }
}
