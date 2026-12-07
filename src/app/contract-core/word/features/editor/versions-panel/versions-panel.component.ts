import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton.component';
import { ChangeDetectionStrategy, Component, inject, linkedSignal, output, resource, signal } from '@angular/core';
import { VersionAction } from '../../../core/enums/editor-action.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { Version } from '../../../core/models/version.models';
import { VersionOpenRequest } from '../../../core/models/version-request.models';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { SecureFileService } from '../../../core/services/secure-file/secure-file.service';
import { VersionsService } from '../../../core/services/versions/versions.service';
import { CompareReportService } from '../../../core/services/compare-report/compare-report.service';
import { runWithBusyId, runWithBusySignal } from '../../../core/utils/busy.util';
import { formatDateTime, fileStamp } from '../../../core/utils/date.util';
import { baseName, downloadBlob } from '../../../core/utils/download.util';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

const BYTES_PER_KB = 1024;

/** Versions of the open file kept in this browser: save one with a note, open, restore, download, delete. */
@Component({
  selector: 'dc-wce-versions-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, IconButton, Skeleton, TextField, TranslatePipe],
  templateUrl: './versions-panel.component.html',
  styleUrl: './versions-panel.component.scss',
})
export class VersionsPanel {
  protected readonly session = inject(EditorSessionService);
  private readonly store = inject(VersionsService);
  private readonly secure = inject(SecureFileService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  protected readonly report = inject(CompareReportService);
  /** Loading a version replaces the document, which the shell owns. */
  readonly opened = output<VersionOpenRequest>();
  /** Comparing marks the differences from a version in the open document, which the shell owns. */
  readonly compared = output<Version>();

  protected readonly Panel = SidePanel;
  protected readonly Action = VersionAction;
  private readonly stored = resource({
    params: () => ({ file: this.session.fileName(), revision: this.store.revision() }),
    loader: ({ params }) => (params.file ? this.store.list(params.file) : Promise.resolve([])),
  });
  /** null until the first list arrives; a reload keeps the previous list on screen. */
  protected readonly versions = linkedSignal<Version[] | undefined, Version[] | null>({
    // IndexedDB can be unavailable (private windows); there is simply nothing to list.
    source: () => (this.stored.hasValue() ? this.stored.value() : this.stored.error() ? [] : undefined),
    computation: (list, previous) => list ?? previous?.value ?? null,
  });
  protected readonly saving = signal(false);
  protected readonly actingId = signal<number | null>(null);
  /** The version whose delete button was pressed once and now asks to be confirmed. */
  protected readonly confirming = signal<number | null>(null);

  protected time(v: Version) {
    return formatDateTime(v.time, this.i18n.dateLocale);
  }

  protected kb(v: Version) {
    return (v.size / BYTES_PER_KB).toFixed(0);
  }

  /** Note typed for the next saved version. */
  protected readonly note = signal('');

  protected async saveNow() {
    const doc = this.session.doc;
    if (!doc) return;
    await runWithBusySignal(this.saving, async () => {
      try {
        // A password-protected document is kept encrypted in the browser too.
        const blob = await this.secure.seal(await doc.save());
        await this.store.save(this.session.fileName(), blob, this.session.author(), this.note().trim());
      } catch {
        // IndexedDB can be unavailable (private windows); the document itself is unchanged.
      }
      this.note.set('');
      this.feedback.info('WORD_EDITOR_MSG_VERSION_SAVED');
    });
  }

  /** Deletes a version; the notice's Undo puts the same record back. */
  private async remove(id: number) {
    const gone = await this.store.remove(id);
    if (!gone) return;
    const restore = () => void this.store.restore(gone).then(() => this.feedback.info('WORD_EDITOR_MSG_RESTORED'), () => undefined);
    this.feedback.info('WORD_EDITOR_MSG_VERSION_DELETED', undefined, { label: 'WORD_EDITOR_UNDO', run: restore });
  }

  protected act(v: Version, action: VersionAction) {
    void runWithBusyId(this.actingId, v.id, async () => {
      if (action === VersionAction.Delete) return this.remove(v.id);
      if (action === VersionAction.Compare) return this.compared.emit(v);
      if (action !== VersionAction.Download) return this.opened.emit({ version: v, restore: action === VersionAction.Restore });
      const blob = await this.store.data(v.id);
      if (!blob) return this.feedback.info('WORD_EDITOR_MSG_VERSION_UNREADABLE');
      downloadBlob(blob, `${baseName(this.session.fileName())} - ${fileStamp(v.time)}.docx`);
    });
  }
}
