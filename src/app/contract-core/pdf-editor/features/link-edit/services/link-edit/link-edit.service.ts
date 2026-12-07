import { computed, inject, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { normalizeLink } from '../../../../pdf-annotations';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { NumberingCommitService } from '../../../page-numbering/services/numbering-commit/numbering-commit.service';
import { sameRect } from '../../../page-objects/frame-geometry.util';
import type { ActiveFrame, PageRect } from '../../../../types/page-objects.types';
import { LinkTargetKind } from '../../../../enums/link-edit-link-target-kind.enum';
import { pageLinks, writeLinkEdits } from '../../link-annotations';
import type { LinkEdit, LinkTarget, PageLink } from '../../../../types/link-edit.types';

const APPLIED_NOTICE = 'PDF_EDITOR_LINK_EDIT_APPLIED';
const PAGES_AROUND = 1;

/**
 * The links of the pages around the one shown, and the changes waiting to be applied to them:
 * a new area, a new address or page, or removal. Apply writes them all as one new version of the
 * document, which one undo takes back.
 */
@Injectable()
export class LinkEditService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly commit = inject(NumberingCommitService);

  private readonly linksState = signal<readonly PageLink[]>([]);
  private readonly selectedState = signal<string | null>(null);
  private readonly editsState = signal<ReadonlyMap<string, LinkEdit>>(new Map());
  private readonly invalidState = signal(false);
  private doc: { revision: number; doc: Promise<PdfDocument> } | null = null;
  private run = 0;

  readonly selectedId = this.selectedState.asReadonly();
  readonly invalid = this.invalidState.asReadonly();
  readonly status = this.commit.status;
  readonly result = this.commit.result;
  readonly canEdit = this.host.canEdit;
  readonly pagesCount = this.host.pagesCount;

  /** The links as they will be once the changes are applied; removed ones are left out. */
  readonly links = computed<PageLink[]>(() => {
    const edits = this.editsState();
    return this.linksState().flatMap(link => {
      const edit = edits.get(link.id);
      if (edit?.remove) return [];
      return [{ ...link, rect: edit?.rect ?? link.rect, target: edit?.target ?? link.target }];
    });
  });
  readonly selected = computed(
    () => this.links().find(link => link.id === this.selectedState()) ?? null
  );
  readonly pending = computed(() => this.editsState().size);
  readonly active = computed<ActiveFrame | null>(() => {
    const link = this.selected();
    if (!link || !this.host.canEdit()) return null;
    const size = this.host.pageSize(link.page);
    const within = size
      ? { x: 0, y: 0, width: size.width, height: size.height }
      : { x: -1e6, y: -1e6, width: 2e6, height: 2e6 };
    return { page: link.page, rect: link.rect, within, crop: false };
  });

  async load(): Promise<void> {
    const run = ++this.run;
    const revision = this.host.documentRevision();
    const current = this.host.currentPage();
    try {
      if (this.doc?.revision !== revision) {
        this.doc = { revision, doc: this.openDocument() };
        this.selectedState.set(null);
        this.editsState.set(new Map());
      }
      const doc = await this.doc.doc;
      if (run !== this.run) return;
      const found: PageLink[] = [];
      const last = Math.min(doc.getPageCount() - 1, current + PAGES_AROUND);
      for (let page = Math.max(0, current - PAGES_AROUND); page <= last; page++)
        found.push(...pageLinks(doc, page));
      const kept = new Set(found.map(link => link.id));
      for (const link of this.linksState())
        if (this.editsState().has(link.id) && !kept.has(link.id)) found.push(link);
      this.linksState.set(found);
    } catch {
      if (run !== this.run) return;
      this.doc = null;
      this.linksState.set([]);
    }
  }

  select(id: string | null): void {
    this.selectedState.set(id);
    this.invalidState.set(false);
  }

  place(rect: PageRect): void {
    const link = this.original();
    if (!link) return;
    this.change(link, { rect: sameRect(rect, link.rect) ? undefined : rect });
  }

  /** Points the link at a web or mail address; false (and flagged) when the text is not one. */
  setUrl(text: string): boolean {
    const url = normalizeLink(text);
    const link = this.original();
    this.invalidState.set(!url);
    if (!url || !link) return false;
    this.change(link, { target: { kind: LinkTargetKind.Url, url } });
    return true;
  }

  /** Flags a page number (1-based) that is not a page of this document, while it is typed. */
  checkPage(page: number): boolean {
    const n = Math.round(page);
    const valid = Number.isFinite(n) && n >= 1 && n <= this.host.pagesCount();
    this.invalidState.set(!valid);
    return valid;
  }

  /** Clears the flag of a target being retyped from scratch, such as after a change of kind. */
  clearInvalid(): void {
    this.invalidState.set(false);
  }

  /** Points the link at page `page` (1-based); false when there is no such page. */
  setPage(page: number): boolean {
    const n = Math.round(page);
    const link = this.original();
    if (!this.checkPage(page) || !link) return false;
    this.change(link, { target: { kind: LinkTargetKind.Page, page: n - 1 } });
    return true;
  }

  remove(): void {
    const link = this.original();
    if (!link) return;
    this.change(link, { remove: true });
    this.selectedState.set(null);
  }

  /** Forgets every change not applied yet. */
  discard(): void {
    this.editsState.set(new Map());
    this.invalidState.set(false);
    this.commit.reset();
  }

  async apply(): Promise<NumberingResult> {
    const edits = [...this.editsState().values()];
    if (!edits.length || !this.host.canEdit()) return NumberingResult.Declined;
    const result = await this.commit.run(
      (bytes, allowBreaking) => writeLinkEdits(bytes, edits, allowBreaking),
      APPLIED_NOTICE
    );
    if (result === NumberingResult.Done) {
      this.editsState.set(new Map());
      this.selectedState.set(null);
      this.doc = null;
      await this.load();
    }
    return result;
  }

  private original(): PageLink | null {
    return this.linksState().find(link => link.id === this.selectedState()) ?? null;
  }

  private change(
    link: PageLink,
    change: { rect?: PageRect; target?: LinkTarget; remove?: boolean }
  ): void {
    const edits = new Map(this.editsState());
    const before = edits.get(link.id);
    const next: LinkEdit = {
      page: link.page,
      index: link.index,
      objectNumber: link.objectNumber,
      rect: 'rect' in change ? change.rect : before?.rect,
      target: change.target ?? before?.target,
      remove: change.remove ?? before?.remove,
    };
    if (next.rect || next.target || next.remove) edits.set(link.id, next);
    else edits.delete(link.id);
    this.editsState.set(edits);
    this.commit.reset();
  }

  private async openDocument(): Promise<PdfDocument> {
    const bytes = await this.host.documentBytes();
    if (!bytes) throw new Error('No document is open');
    return PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  }
}
