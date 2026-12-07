import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  untracked,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { NumberingCommitService } from '../../../page-numbering/services/numbering-commit/numbering-commit.service';
import { PageFramesComponent } from '../../../page-objects/components/page-frames/page-frames.component';
import type { PageFrame, PageRect } from '../../../../types/page-objects.types';
import { LinkTargetKind } from '../../../../enums/link-edit-link-target-kind.enum';
import { LinkEditService } from '../../services/link-edit/link-edit.service';

const RESULT_KEYS: Partial<Record<NumberingResult, string>> = {
  [NumberingResult.Done]: 'PDF_EDITOR_LINK_EDIT_APPLIED',
  [NumberingResult.Failed]: 'PDF_EDITOR_NUMBERING_FAILED',
  [NumberingResult.SignaturesKept]: 'PDF_EDITOR_NUMBERING_SIGNATURES',
  [NumberingResult.Confirming]: 'PDF_EDITOR_NUMBERING_CONFIRM_TEXT',
};

/**
 * Edit links: click a link area on the page to change where it goes (an address or a page of
 * this document), drag it or its handles to change its area, or delete it. The changes wait in a
 * list and Apply writes them into the file as one step that undo takes back.
 */
@Component({
  selector: 'dc-pdf-link-edit',
  imports: [TranslatePipe, MatIconModule, PageFramesComponent],
  providers: [LinkEditService, NumberingCommitService],
  templateUrl: './link-edit-bar.component.html',
  styleUrl: './link-edit-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkEditBarComponent {
  protected readonly service = inject(LinkEditService);
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly panels = inject(FeaturePanelsService);
  private readonly translate = inject(TranslateService);

  protected readonly Kind = LinkTargetKind;
  protected readonly kinds: readonly { kind: LinkTargetKind; key: string }[] = [
    { kind: LinkTargetKind.Url, key: 'PDF_EDITOR_LINK_EDIT_KIND_URL' },
    { kind: LinkTargetKind.Page, key: 'PDF_EDITOR_LINK_EDIT_KIND_PAGE' },
  ];
  /** The kind of target being typed for the picked link. */
  protected readonly kind = linkedSignal<LinkTargetKind>(() =>
    this.service.selected()?.target.kind === LinkTargetKind.Page
      ? LinkTargetKind.Page
      : LinkTargetKind.Url
  );
  protected readonly working = computed(() => this.service.status() === TaskStatus.Working);
  protected readonly frames = computed<PageFrame[]>(() =>
    this.service.links().map(link => ({
      id: link.id,
      page: link.page,
      rect: link.rect,
      label: this.describe(link.target.kind, link.target.url, link.target.page),
    }))
  );
  protected readonly messageKey = computed(() => {
    if (this.working()) return 'PDF_EDITOR_NUMBERING_WORKING';
    const result = this.service.result();
    return result ? (RESULT_KEYS[result] ?? null) : null;
  });

  constructor() {
    effect(() => {
      this.host.documentRevision();
      this.host.currentPage();
      untracked(() => void this.service.load());
    });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      if (this.service.selectedId()) this.service.select(null);
      else this.close();
    };
    document.addEventListener('keydown', onKey, { capture: true });
    inject(DestroyRef).onDestroy(() =>
      document.removeEventListener('keydown', onKey, { capture: true })
    );
  }

  protected close(): void {
    this.panels.close();
  }

  protected pick(id: string): void {
    this.service.select(id === this.service.selectedId() ? null : id);
  }

  protected place(rect: PageRect): void {
    this.service.place(rect);
  }

  protected pickKind(kind: LinkTargetKind): void {
    this.kind.set(kind);
    this.service.clearInvalid();
  }

  protected checkTarget(input: HTMLInputElement): void {
    if (this.kind() === LinkTargetKind.Page) this.service.checkPage(input.valueAsNumber);
    else if (this.service.invalid()) this.service.clearInvalid();
  }

  protected useTarget(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    if (this.kind() === LinkTargetKind.Page) this.service.setPage(input.valueAsNumber);
    else this.service.setUrl(input.value);
  }

  protected apply(): void {
    void this.service.apply();
  }

  protected describe(kind: LinkTargetKind, url?: string, page?: number): string {
    if (kind === LinkTargetKind.Url && url)
      return this.translate.instant('PDF_EDITOR_LINK_EDIT_TO_URL', { url });
    if (kind === LinkTargetKind.Page && page !== undefined)
      return this.translate.instant('PDF_EDITOR_LINK_EDIT_TO_PAGE', { n: page + 1 });
    return this.translate.instant('PDF_EDITOR_LINK_EDIT_TO_OTHER');
  }
}
