import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { DocumentKind } from '../../../../../core/data/data.enums';
import { ContractDocument } from '../../../../../core/data/data.types';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../../../shared/ui/icon/icon.component';
import { ToastService } from '../../../../../shared/ui/toast/toast.service';
import { ContractFormState } from '../../contract-form.state';
import { FormStep } from '../../contract-form.types';

const MAX_MB = 20;
const ACCEPTED = /\.(pdf|docx?)$/i;

@Component({
  selector: 'app-documents-step',
  imports: [IconComponent, TranslatePipe],
  templateUrl: './documents-step.component.html',
  styleUrl: './documents-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentsStepComponent {
  protected readonly state = inject(ContractFormState);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly docs = computed(() => this.state.model().documents);
  protected readonly show = computed(() => this.state.showErrors(FormStep.Documents));
  protected readonly dragging = signal(false);
  protected readonly maxMb = MAX_MB;
  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');

  protected browse(): void {
    this.picker().nativeElement.click();
  }

  protected onPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.add(Array.from(input.files ?? []));
    input.value = '';
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.add(Array.from(event.dataTransfer?.files ?? []));
  }

  protected makeMain(index: number): void {
    const list = [...this.docs()];
    const [doc] = list.splice(index, 1);
    list.unshift(doc);
    this.state.patch({ documents: this.normalise(list) });
  }

  protected remove(id: string): void {
    this.state.removeFile(id);
    this.state.patch({ documents: this.normalise(this.docs().filter(d => d.id !== id)) });
  }

  protected size(kb: number): string {
    return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
  }

  protected ext(name: string): string {
    return (name.split('.').pop() ?? '').toUpperCase().slice(0, 4);
  }

  private add(files: File[]): void {
    const accepted: ContractDocument[] = [];
    for (const file of files) {
      if (!ACCEPTED.test(file.name)) {
        this.toast.error(this.i18n.t('docs.badType', { name: file.name }));
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        this.toast.error(this.i18n.t('docs.tooBig', { name: file.name, max: MAX_MB }));
        continue;
      }
      const id = `f-${Date.now().toString(36)}-${accepted.length}`;
      this.state.addFile(id, file);
      accepted.push({
        id,
        name: file.name,
        kind: DocumentKind.Attachment,
        pages: Math.max(1, Math.round(file.size / 60_000)),
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
    }
    if (!accepted.length) return;
    this.state.patch({ documents: this.normalise([...this.docs(), ...accepted]) });
    this.toast.success(this.i18n.t('docs.added', { count: accepted.length }));
  }

  private normalise(list: ContractDocument[]): ContractDocument[] {
    return list.map((d, i) => ({ ...d, kind: i === 0 ? DocumentKind.Main : DocumentKind.Attachment }));
  }
}
