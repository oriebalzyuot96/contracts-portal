import { inject, Injectable } from '@angular/core';
import type { ObjectRef } from '../../../engine/editor';
import type { CitationStyle, Source } from '../../../engine/bibliography';
import type { CaptionSpec, IndexMark, IndexOptions } from '../../../engine/references';
import type { CombineGap } from '../../../engine/combine';
import type { DocxDocument as DocxDocumentType } from '../../../engine/document';
import type { TocOptions } from '../../../engine/toc';
import type { AuthorityCategory, AuthorityMark } from '../../../engine/authorities';
import {
  InsertDialog,
  NoteKind,
  ReferenceAction,
  ReferencesDialog,
  TOC_LEVEL_ACTIONS,
  TocAction,
} from '../../enums/editor-action.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { Cue } from '../../enums/cue.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { assertWordUpload } from '../../utils/word-upload.util';
import { I18nService } from '../i18n/i18n.service';
import { SoundService } from '../sound/sound.service';

const GAP_KEYS: Record<CombineGap, TranslationKey> = {
  headers: 'WORD_EDITOR_COMBINE_GAP_HEADERS',
  notes: 'WORD_EDITOR_COMBINE_GAP_NOTES',
  comments: 'WORD_EDITOR_COMBINE_GAP_COMMENTS',
  pictures: 'WORD_EDITOR_COMBINE_GAP_PICTURES',
  objects: 'WORD_EDITOR_COMBINE_GAP_OBJECTS',
};

const NOTE_MOVES: Partial<Record<string, { kind: NoteKind; forward: boolean }>> = {
  [ReferenceAction.NextFootnote]: { kind: NoteKind.Footnote, forward: true },
  [ReferenceAction.PreviousFootnote]: { kind: NoteKind.Footnote, forward: false },
  [ReferenceAction.NextEndnote]: { kind: NoteKind.Endnote, forward: true },
  [ReferenceAction.ShowNotes]: { kind: NoteKind.Footnote, forward: true },
};

/** Word's References tab (contents, notes, captions, table of figures, index, citations) and Review > Combine. */
@Injectable()
export class ReferencesService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly i18n = inject(I18nService);

  /** The References menu items that are not bookmarks, cross-references or Update fields. */
  action(action: string) {
    const ed = this.session.editor;
    if (!ed) return;
    const note = NOTE_MOVES[action];
    if (note) return this.goToNote(note.kind, note.forward, action === ReferenceAction.ShowNotes);
    if (this.session.refuseReadOnly()) return;
    if (action === ReferenceAction.UpdateIndex) return this.updateIndex();
    if (action === ReferenceAction.UpdateAuthorities) return this.updateAuthorities();
    if (action === ReferenceAction.NoteSettings) {
      if (this.session.untracked()) return;
      return this.session.insertDialog.set(InsertDialog.NoteSettings);
    }
    if (this.session.untracked()) return;
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_REF_BODY_ONLY');
    switch (action) {
      case ReferenceAction.Caption:
        return this.openCaption(this.session.view?.selectedObject ?? null);
      case ReferenceAction.Figures:
        return this.session.referencesDialog.set(ReferencesDialog.Figures);
      case ReferenceAction.MarkEntry:
        return this.session.referencesDialog.set(ReferencesDialog.MarkEntry);
      case ReferenceAction.Index:
        if (ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_INDEX_OUTSIDE_TABLE');
        return this.session.referencesDialog.set(ReferencesDialog.Index);
      case ReferenceAction.Sources:
        return this.session.referencesDialog.set(ReferencesDialog.Sources);
      case ReferenceAction.Citation:
        if (!ed.doc.sources.length) this.feedback.info('WORD_EDITOR_MSG_ADD_SOURCE_FIRST');
        return this.session.referencesDialog.set(
          ed.doc.sources.length ? ReferencesDialog.Citation : ReferencesDialog.Sources
        );
      case ReferenceAction.Bibliography:
        return this.insertBibliography();
      case ReferenceAction.Placeholder:
        return this.session.run(e =>
          e.insertPlaceholderCitation(this.session.fmt().rtl ? 'ar' : 'en')
        );
      case ReferenceAction.MarkCitation:
        return this.session.referencesDialog.set(ReferencesDialog.MarkCitation);
      case ReferenceAction.Authorities:
        if (ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_INDEX_OUTSIDE_TABLE');
        return this.session.referencesDialog.set(ReferencesDialog.Authorities);
    }
  }

  /**
   * Word's Next / Previous Footnote and Next Endnote: the caret goes to the reference in the body.
   * Show Notes opens the text of the next footnote instead, or of the one before when none follows.
   */
  private goToNote(kind: NoteKind, forward: boolean, open: boolean) {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    if (editor.story) view.exitStory();
    const key =
      editor.goToNote(kind, forward) ?? (open ? editor.goToNote(kind, false, true) : null);
    if (!key)
      return this.feedback.info(
        kind === NoteKind.Footnote ? 'WORD_EDITOR_MSG_NO_FOOTNOTE' : 'WORD_EDITOR_MSG_NO_ENDNOTE'
      );
    if (open) return view.enterNote(key);
    this.session.syncFormat();
    this.session.focus();
  }

  /** The Contents menu past Insert and Update: Custom..., Remove and Word's Add Text levels. */
  tocAction(action: string) {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_REF_BODY_ONLY');
    if (action === TocAction.Custom) return this.session.referencesDialog.set(ReferencesDialog.Toc);
    if (action === TocAction.Manual) return this.session.run(e => e.insertManualToc());
    if (action === TocAction.Titled) {
      const view = this.session.view;
      return view ? this.session.run(e => e.insertTitledToc(view.pageOf)) : undefined;
    }
    if (action === TocAction.Remove) {
      let n = 0;
      this.session.run(e => (n = e.removeToc()));
      return this.feedback.info(n ? 'WORD_EDITOR_MSG_TOC_REMOVED' : 'WORD_EDITOR_MSG_NO_TOC');
    }
    const level = TOC_LEVEL_ACTIONS.indexOf(action);
    if (level < 0 && action !== TocAction.NoLevel) return;
    this.session.run(e => e.setTocLevel(level < 0 ? null : level));
    this.feedback.info(level < 0 ? 'WORD_EDITOR_MSG_TOC_LEVEL_NONE' : 'WORD_EDITOR_MSG_TOC_LEVEL', {
      n: level + 1,
    });
  }

  /** Custom Table of Contents: the document's table takes the options, or a new one goes in at the caret. */
  applyToc(o: TocOptions) {
    const view = this.session.view;
    if (!view) return;
    if (!this.session.editor?.tocOptions() && this.session.editor?.cellAt())
      return this.feedback.info('WORD_EDITOR_MSG_INDEX_OUTSIDE_TABLE');
    this.session.run(e => e.applyTocOptions(o, view.pageOf));
  }

  /** Insert Caption for the table at the caret, a picture (from its context menu) or the paragraph. */
  openCaption(object: ObjectRef | null) {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (this.session.editor.story) return this.feedback.info('WORD_EDITOR_MSG_REF_BODY_ONLY');
    this.session.captionObject.set(object);
    this.session.referencesDialog.set(ReferencesDialog.Caption);
  }

  close() {
    this.session.referencesDialog.set(null);
    this.session.captionObject.set(null);
    this.session.focus();
  }

  insertCaption(spec: CaptionSpec): boolean {
    let done = false;
    const object = this.session.captionObject();
    this.session.run(e => (done = e.insertCaption(spec, object)));
    if (done) this.sound.play(Cue.Pop);
    return done;
  }

  insertTableOfFigures(label: string) {
    const view = this.session.view;
    if (!view || !label.trim()) return;
    this.session.run(e => e.insertTableOfFigures(label, view.pageOf));
  }

  markEntry(mark: IndexMark, all: boolean): number {
    let n = 0;
    this.session.run(e => (n = e.markIndexEntry(mark, all)));
    if (n) this.feedback.info('WORD_EDITOR_MSG_INDEX_MARKED', { n });
    return n;
  }

  insertIndex(o: IndexOptions) {
    const view = this.session.view;
    if (!view) return;
    let done = false;
    this.session.run(e => (done = e.insertIndex(o, view.pageOf)));
    if (!done) this.feedback.info('WORD_EDITOR_MSG_INDEX_OUTSIDE_TABLE');
  }

  markAuthority(mark: AuthorityMark, all: boolean): number {
    let n = 0;
    this.session.run(e => (n = e.markAuthority(mark, all)));
    if (n) this.feedback.info('WORD_EDITOR_MSG_AUTHORITY_MARKED', { n });
    return n;
  }

  /** Insert Table of Authorities for one category, or with null for every category that has a citation. */
  insertAuthorities(category: AuthorityCategory | null) {
    const view = this.session.view;
    if (!view) return;
    let done = false;
    this.session.run(e => (done = e.insertAuthorities(category, view.pageOf)));
    if (!done) this.feedback.info('WORD_EDITOR_MSG_INDEX_OUTSIDE_TABLE');
  }

  private updateAuthorities() {
    const view = this.session.view;
    if (!view) return;
    let n = 0;
    this.session.run(e => (n = e.updateAuthorities(view.pageOf)));
    this.feedback.info(
      n ? 'WORD_EDITOR_MSG_AUTHORITIES_UPDATED' : 'WORD_EDITOR_MSG_NO_AUTHORITIES_TABLE',
      { n }
    );
  }

  private updateIndex() {
    const view = this.session.view;
    if (!view) return;
    let n = 0;
    this.session.run(e => (n = e.updateIndex(view.pageOf)));
    this.feedback.info(n ? 'WORD_EDITOR_MSG_INDEX_UPDATED' : 'WORD_EDITOR_MSG_NO_INDEX', { n });
  }

  saveSources(sources: Source[], style: CitationStyle) {
    this.session.run(e => e.setSources(sources, style));
  }

  insertCitation(tag: string) {
    this.session.run(e => e.insertCitation(tag));
  }

  private insertBibliography() {
    const ed = this.session.editor!;
    if (ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_INDEX_OUTSIDE_TABLE');
    if (!ed.citedTags().length) this.feedback.info('WORD_EDITOR_MSG_NO_CITATIONS');
    this.session.run(e => e.insertBibliography());
  }

  /**
   * Review > Combine: the chosen .docx is compared with this document and its differences come in
   * as tracked changes by its last author, then the Review panel opens on them.
   */
  async combine(file: File | null): Promise<void> {
    const editor = this.session.editor;
    if (!file || !editor || this.session.refuseReadOnly()) return;
    const { DocxDocument } = await import('../../../engine/document');
    let other: DocxDocumentType;
    try {
      await assertWordUpload(file);
      other = await DocxDocument.open(new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      return this.feedback.fail(err, 'WORD_EDITOR_MSG_COMBINE_UNREADABLE');
    }
    try {
      const author =
        other.lastAuthor ||
        file.name.replace(/\.docx?$/i, '') ||
        this.i18n.t('WORD_EDITOR_COMBINE_AUTHOR');
      const { count, gaps } = await editor.combineWith(other, author);
      this.session.syncFormat();
      if (!count && !gaps.length) return this.feedback.info('WORD_EDITOR_MSG_COMBINE_SAME');
      const missing = gaps
        .map(g => this.i18n.t(GAP_KEYS[g]))
        .join(this.i18n.t('WORD_EDITOR_LIST_SEPARATOR'));
      if (gaps.length)
        this.feedback.info('WORD_EDITOR_MSG_COMBINED_GAPS', { n: count, author, missing });
      else this.feedback.info('WORD_EDITOR_MSG_COMBINED', { n: count, author });
      if (count) this.session.side.set(SidePanel.Review);
    } finally {
      other.dispose();
    }
  }
}
