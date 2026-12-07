import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingCommitService } from '../../services/numbering-commit/numbering-commit.service';
import { TocService } from '../../services/toc/toc.service';
import type { TocAction } from '../../../../models/page-numbering-toc-action.model';
/**
 * The table of contents (bookmarks): add one for the page being looked at, rename, move up or
 * down, indent and outdent, point at the current page, and delete.
 */
@Component({
  selector: 'dc-pdf-toc-tab',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './toc-tab.component.html',
  styleUrl: './toc-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TocTabComponent {
  protected readonly service = inject(TocService);
  protected readonly commit = inject(NumberingCommitService);
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly translate = inject(TranslateService);

  protected readonly canEdit = this.host.canEdit;
  protected readonly actions: readonly TocAction[] = [
    {
      id: 'up',
      icon: 'arrow_upward',
      labelKey: 'PDF_EDITOR_TOC_MOVE_UP',
      enabled: () => this.service.can().up,
      run: () => this.service.moveUp(),
    },
    {
      id: 'down',
      icon: 'arrow_downward',
      labelKey: 'PDF_EDITOR_TOC_MOVE_DOWN',
      enabled: () => this.service.can().down,
      run: () => this.service.moveDown(),
    },
    {
      id: 'outdent',
      icon: 'format_indent_decrease',
      labelKey: 'PDF_EDITOR_TOC_OUTDENT',
      enabled: () => this.service.can().outdent,
      run: () => this.service.outdent(),
    },
    {
      id: 'indent',
      icon: 'format_indent_increase',
      labelKey: 'PDF_EDITOR_TOC_INDENT',
      enabled: () => this.service.can().indent,
      run: () => this.service.indent(),
    },
    {
      id: 'jump',
      icon: 'my_location',
      labelKey: 'PDF_EDITOR_TOC_JUMP_HERE',
      enabled: () => this.service.can().jump,
      run: () => this.service.jumpHere(),
    },
    {
      id: 'delete',
      icon: 'delete',
      labelKey: 'PDF_EDITOR_TOC_DELETE',
      enabled: () => this.service.can().remove,
      run: () => this.service.remove(),
    },
  ];
  protected readonly incomplete = computed(() => !this.service.complete());

  constructor() {
    void this.service.load();
  }

  protected add(): void {
    const page = this.host.currentPage() + 1;
    this.service.add(this.translate.instant('PDF_EDITOR_BOOKMARK_DEFAULT', { n: page }));
  }

  protected rename(index: number, event: Event): void {
    this.service.rename(index, (event.target as HTMLInputElement).value);
  }

  protected apply(): void {
    void this.service.apply();
  }
}
