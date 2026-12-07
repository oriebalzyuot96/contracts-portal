import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { BindingEdge, SheetOrientation, SheetSide } from '@contract-core/pdf-library/impose';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { BookletBlockReason } from '../../../../enums/booklet-block-reason.enum';
import { BookletCheck } from '../../../../enums/booklet-check.enum';
import { BookletSheetSize } from '../../../../enums/booklet-sheet-size.enum';
import { BookletService } from '../../services/booklet/booklet.service';
import { BOOKLET_MAX_CREEP_MM } from '../../../../constants/booklet-2.constants';

function pick<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find(item => item === value);
}

/**
 * Print as booklet: choose the sheet, its orientation, the binding edge (right for Arabic
 * documents), creep and printer's marks, see how many sheets it takes and which pages share each
 * side, and download the booklet as a new file.
 */
@Component({
  selector: 'dc-pdf-booklet-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './booklet-panel.component.html',
  styleUrl: './booklet-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookletPanelComponent extends FeatureDialog {
  protected readonly service = inject(BookletService);

  protected readonly Status = TaskStatus;
  protected readonly Check = BookletCheck;
  protected readonly Side = SheetSide;
  protected readonly maxCreep = BOOKLET_MAX_CREEP_MM;
  protected readonly sizes: readonly BookletSheetSize[] = [
    BookletSheetSize.A4,
    BookletSheetSize.A3,
    BookletSheetSize.Letter,
  ];
  protected readonly sizeKeys: Record<BookletSheetSize, string> = {
    [BookletSheetSize.A4]: 'PDF_EDITOR_BOOKLET_SIZE_A4',
    [BookletSheetSize.A3]: 'PDF_EDITOR_BOOKLET_SIZE_A3',
    [BookletSheetSize.Letter]: 'PDF_EDITOR_BOOKLET_SIZE_LETTER',
  };
  protected readonly orientations: readonly SheetOrientation[] = [
    SheetOrientation.Landscape,
    SheetOrientation.Portrait,
  ];
  protected readonly orientationKeys: Record<SheetOrientation, string> = {
    [SheetOrientation.Landscape]: 'PDF_EDITOR_BOOKLET_ORIENTATION_LANDSCAPE',
    [SheetOrientation.Portrait]: 'PDF_EDITOR_BOOKLET_ORIENTATION_PORTRAIT',
  };
  protected readonly sizeOptions = featureOptions(this.sizes, this.sizeKeys);
  protected readonly orientationOptions = featureOptions(this.orientations, this.orientationKeys);
  protected readonly bindings: readonly BindingEdge[] = [BindingEdge.Left, BindingEdge.Right];
  protected readonly bindingKeys: Record<BindingEdge, string> = {
    [BindingEdge.Left]: 'PDF_EDITOR_BOOKLET_BINDING_LEFT',
    [BindingEdge.Right]: 'PDF_EDITOR_BOOKLET_BINDING_RIGHT',
  };
  /** What the hint under the binding choice says: what the document gave, or that the choice differs. */
  protected readonly bindingHintKey = computed(() => {
    const detected = this.service.detectedRightToLeft();
    if (detected === null) return 'PDF_EDITOR_BOOKLET_BINDING_HINT';
    const onRight = this.service.settings().binding === BindingEdge.Right;
    if (detected === onRight) {
      return detected
        ? 'PDF_EDITOR_BOOKLET_BINDING_DETECTED_RTL'
        : 'PDF_EDITOR_BOOKLET_BINDING_DETECTED_LTR';
    }
    return detected
      ? 'PDF_EDITOR_BOOKLET_BINDING_OVERRIDE_RTL'
      : 'PDF_EDITOR_BOOKLET_BINDING_OVERRIDE_LTR';
  });
  protected readonly blockKeys: Record<BookletBlockReason, string> = {
    [BookletBlockReason.Protected]: 'PDF_EDITOR_BOOKLET_BLOCKED_PROTECTED',
    [BookletBlockReason.Signed]: 'PDF_EDITOR_BOOKLET_BLOCKED_SIGNED',
    [BookletBlockReason.Unreadable]: 'PDF_EDITOR_BOOKLET_BLOCKED_UNREADABLE',
  };

  constructor() {
    super();
    void this.service.inspect();
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected onSize(choice: string): void {
    const size = pick(this.sizes, choice);
    if (size) this.service.patch({ size });
  }

  protected onOrientation(choice: string): void {
    const orientation = pick(this.orientations, choice);
    if (orientation) this.service.patch({ orientation });
  }

  protected onBinding(event: Event): void {
    const binding = pick(this.bindings, this.value(event));
    if (binding) this.service.patch({ binding });
  }

  protected onCreep(event: Event): void {
    const text = this.value(event);
    if (text.trim() === '') return;
    this.service.patch({ creepMm: Number(text) });
  }

  protected create(): void {
    void this.service.create();
  }
}
