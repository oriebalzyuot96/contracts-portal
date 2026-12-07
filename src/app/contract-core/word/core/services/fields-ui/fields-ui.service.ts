import { computed, inject, Injectable, signal } from '@angular/core';
import { FieldsTab, InspectorSection } from '../../enums/fields-tab.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { ViewportService } from '../viewport/viewport.service';

/**
 * UI state of the fields experience shared by the panel, the phone dock and the sheets:
 * the open tab, the open bottom sheet, the open inspector sections and a palette drag in progress.
 */
@Injectable()
export class FieldsUiService {
  private readonly viewport = inject(ViewportService);
  readonly tab = signal(FieldsTab.Palette);
  /** The phone bottom sheet that is open, if any. */
  readonly sheet = signal<FieldsTab | null>(null);
  readonly sections = signal<ReadonlySet<InspectorSection>>(new Set([InspectorSection.Content]));
  /** A palette item is being dragged: an open sheet steps aside so the page shows. */
  readonly dragging = signal(false);
  readonly narrow = this.viewport.phone;
  private readonly session = inject(EditorSessionService);
  /** On phones the field tools replace the panel dock while fields are being placed. */
  readonly dock = computed(
    () =>
      this.viewport.phone() &&
      this.session.side() === SidePanel.Signatures &&
      !!this.session.viewRef()
  );
  /** How many fields are selected on the pages. */
  readonly selectionCount = computed(() => {
    this.session.fieldTick();
    return this.session.viewRef()?.store.selection.size ?? 0;
  });
  /** A field type is armed: the next click on a page places it. */
  readonly painting = computed(() => {
    this.session.fieldTick();
    return !!this.session.viewRef()?.painter;
  });

  /** Shows a tab: in the side panel on wide screens, as a sheet on phones. */
  show(tab: FieldsTab): void {
    this.tab.set(tab);
    if (this.narrow()) this.sheet.set(tab);
  }

  closeSheet(): void {
    this.sheet.set(null);
  }

  toggleSection(section: InspectorSection, open: boolean): void {
    const next = new Set(this.sections());
    if (open) next.add(section);
    else next.delete(section);
    this.sections.set(next);
  }
}
