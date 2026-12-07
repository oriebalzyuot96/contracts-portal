import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BottomSheet } from '../../shared/ui/bottom-sheet/bottom-sheet.component';
import { Icon } from '../../shared/ui/icon/icon.component';
import { Skeleton } from '../../shared/ui/skeleton/skeleton.component';
import { CommentsPanel } from '../../features/editor/comments-panel/comments-panel.component';
import { FindPanel } from '../../features/editor/find-panel/find-panel.component';
import { PlaceholdersPanel } from '../../features/editor/placeholders-panel/placeholders-panel.component';
import { ShortcutsPanel } from '../../features/editor/shortcuts-panel/shortcuts-panel.component';
import { ClauseLibraryPanel } from '../../features/editor/clause-library-panel/clause-library-panel.component';
import { PropertiesPanel } from '../../features/editor/properties-panel/properties-panel.component';
import { StylesPanel } from '../../features/editor/styles-panel/styles-panel.component';
import { ReviewPanel } from '../../features/editor/review-panel/review-panel.component';
import { VersionsPanel } from '../../features/editor/versions-panel/versions-panel.component';
import { OutlinePanel } from '../../features/editor/outline-panel/outline-panel.component';
import { GalleryPanel } from '../../features/editor/gallery-panel/gallery-panel.component';
import { AccessibilityPanel } from '../../features/editor/accessibility-panel/accessibility-panel.component';
import { TemplateCheckPanel } from '../../features/editor/template-check-panel/template-check-panel.component';
import { FieldsPanel } from '../../features/editor/fields-panel/fields-panel.component';
import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { CommentLayoutService } from '../../core/services/comment-layout/comment-layout.service';
import { StylesService } from '../../core/services/styles/styles.service';
import { GalleryService } from '../../core/services/gallery/gallery.service';
import { ContractToolsService } from '../../core/services/contract-tools/contract-tools.service';
import { ShellShortcutsService } from '../../core/services/shell-shortcuts/shell-shortcuts.service';
import { ViewportService } from '../../core/services/viewport/viewport.service';
import { CONTRACT_EDITOR } from '../contract-editor.token';

/** The contract editor's tools pane: the tab rail and the open panel (fields, comments, review, versions and the rest). */
@Component({
  selector: 'dc-wce-contract-tools-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    BottomSheet,
    Icon,
    Skeleton,
    CommentsPanel,
    FindPanel,
    PlaceholdersPanel,
    ShortcutsPanel,
    ClauseLibraryPanel,
    PropertiesPanel,
    StylesPanel,
    ReviewPanel,
    VersionsPanel,
    OutlinePanel,
    GalleryPanel,
    AccessibilityPanel,
    TemplateCheckPanel,
    FieldsPanel,
  ],
  templateUrl: './contract-tools-pane.component.html',
  styleUrl: './contract-tools-pane.component.scss',
})
export class ContractToolsPane {
  protected readonly session = inject(EditorSessionService);
  protected readonly comments = inject(CommentLayoutService);
  protected readonly styles = inject(StylesService);
  protected readonly gallery = inject(GalleryService);
  protected readonly tools = inject(ContractToolsService);
  protected readonly shortcuts = inject(ShellShortcutsService);
  protected readonly viewport = inject(ViewportService);
  protected readonly host = inject(CONTRACT_EDITOR);
}
