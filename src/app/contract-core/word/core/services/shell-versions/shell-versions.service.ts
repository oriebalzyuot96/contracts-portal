import { inject, Injectable } from '@angular/core';
import { EditorMode } from '../../enums/editor-mode.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { Version } from '../../models/version.models';
import { VersionOpenRequest } from '../../models/version-request.models';
import { formatDateTime } from '../../utils/date.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { FileActionsService } from '../file-actions/file-actions.service';
import { I18nService } from '../i18n/i18n.service';
import { SecureFileService } from '../secure-file/secure-file.service';
import { VersionsService } from '../versions/versions.service';
import { DocumentLoader } from './types/shell-versions.types';

/** Opening, restoring and comparing a saved version of the open document. */
@Injectable()
export class ShellVersionsService {
  private readonly session = inject(EditorSessionService);
  private readonly versions = inject(VersionsService);
  private readonly feedback = inject(FeedbackService);
  private readonly files = inject(FileActionsService);
  private readonly secure = inject(SecureFileService);
  private readonly i18n = inject(I18nService);

  /** Opens a version to read, or restores it for editing after keeping the unsaved work as a version. */
  async open(req: VersionOpenRequest, load: DocumentLoader): Promise<void> {
    const blob = await this.versions.data(req.version.id);
    if (!blob) return this.feedback.info('WORD_EDITOR_MSG_VERSION_UNREADABLE');
    const s = this.session;
    const name = s.fileName();
    if (req.restore && s.dirty() && s.doc)
      await this.files.storeVersion(
        await s.doc.save(),
        this.i18n.t('WORD_EDITOR_VERSION_BEFORE_RESTORE')
      );
    await load(await blob.arrayBuffer(), name, req.restore ? EditorMode.Edit : EditorMode.View);
    const time = formatDateTime(req.version.time, this.i18n.dateLocale);
    if (req.restore) {
      // The restored copy differs from the file on disk until it is saved again.
      s.savedChanges = -1;
      s.dirty.set(true);
      this.feedback.info('WORD_EDITOR_MSG_VERSION_RESTORED', { time });
    } else this.feedback.info('WORD_EDITOR_MSG_VERSION_OPENED', { time });
    s.side.set(SidePanel.Versions);
  }

  /** Compare documents: the differences from an older version become tracked changes to review. */
  async compare(version: Version): Promise<void> {
    const s = this.session;
    const editor = s.editor;
    const blob = await this.versions.data(version.id);
    if (!editor || !blob) return this.feedback.info('WORD_EDITOR_MSG_VERSION_UNREADABLE');
    const file = await this.secure.unlock(new Uint8Array(await blob.arrayBuffer()), s.fileName());
    if (!file) return;
    const { DocxDocument } = await import('../../../engine/document');
    const old = await DocxDocument.open(file.data);
    try {
      const n = await editor.compareWith(old, this.i18n.t('WORD_EDITOR_COMPARISON_AUTHOR'));
      const time = formatDateTime(version.time, this.i18n.dateLocale);
      if (!n) return this.feedback.info('WORD_EDITOR_MSG_COMPARE_SAME', { time });
      this.feedback.info('WORD_EDITOR_MSG_COMPARED', { n, time });
      s.side.set(SidePanel.Review);
    } finally {
      old.dispose();
    }
  }
}
