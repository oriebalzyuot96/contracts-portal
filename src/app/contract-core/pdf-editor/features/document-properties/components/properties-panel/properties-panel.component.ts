import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import type { PropertiesForm } from '../../../../types/document-properties.types';
import { DocumentPropertiesService } from '../../services/document-properties/document-properties.service';
import type { PropertyField } from '../../../../models/document-properties-property-field.model';
/**
 * The document's properties: title, author, subject, keywords, creator and producer to read and
 * change, facts about the file, and the removal of identifying data before the file is sent.
 */
@Component({
  selector: 'dc-pdf-properties-panel',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './properties-panel.component.html',
  styleUrl: './properties-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertiesPanelComponent extends FeatureDialog {
  protected readonly service = inject(DocumentPropertiesService);

  protected readonly Status = TaskStatus;
  protected readonly textFields: readonly PropertyField[] = [
    { id: 'title', labelKey: 'PDF_EDITOR_PROPS_FIELD_TITLE' },
    { id: 'author', labelKey: 'PDF_EDITOR_PROPS_FIELD_AUTHOR' },
    { id: 'subject', labelKey: 'PDF_EDITOR_PROPS_FIELD_SUBJECT' },
    { id: 'keywords', labelKey: 'PDF_EDITOR_PROPS_FIELD_KEYWORDS' },
    { id: 'creator', labelKey: 'PDF_EDITOR_PROPS_FIELD_CREATOR' },
    { id: 'producer', labelKey: 'PDF_EDITOR_PROPS_FIELD_PRODUCER' },
  ];
  protected readonly removalItems: readonly string[] = [
    'PDF_EDITOR_PROPS_REMOVE_INFO',
    'PDF_EDITOR_PROPS_REMOVE_XMP',
    'PDF_EDITOR_PROPS_REMOVE_FILES',
    'PDF_EDITOR_PROPS_REMOVE_SCRIPTS',
    'PDF_EDITOR_PROPS_REMOVE_KEPT',
  ];
  protected readonly yesKey = 'PDF_EDITOR_PROPS_YES';
  protected readonly factIcons: Readonly<Record<string, string | undefined>> = {
    pages: 'description',
    size: 'sd_storage',
    version: 'tag',
    created: 'event',
    modified: 'edit_calendar',
    signed: 'verified',
    encrypted: 'lock',
    tagged: 'accessibility_new',
    javascript: 'code',
    attachments: 'attach_file',
  };
  protected readonly working = computed(() => this.service.status() === TaskStatus.Working);

  constructor() {
    super();
    void this.service.load();
  }

  protected edit(field: keyof PropertiesForm, event: Event): void {
    this.service.patch({ [field]: (event.target as HTMLInputElement).value });
  }

  protected save(): void {
    void this.service.save();
  }

  protected removeSensitive(): void {
    void this.service.removeSensitive();
  }
}
