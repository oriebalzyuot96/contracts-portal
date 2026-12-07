import { computed, inject, Injectable, signal } from '@angular/core';
import { applyRules, ruleVariables } from '../../../engine/conditions';
import { DataFileError, DataFileFailure, MergeTable, readDataFile } from '../../../engine/merge/data-source';
import { autoMapping, blanks, joinRecords, MergeMapping, recordFileNames, recordValues } from '../../../engine/merge/merge';
import { MergeOutput } from '../../../engine/merge/merge.enum';
import { Block } from '../../../engine/model';
import { fillBlocks } from '../../../engine/placeholders';
import { validateValue } from '../../../engine/variables';
import { loadZip } from '../../../engine/zip';
import { Cue } from '../../enums/cue.enum';
import { baseName, downloadBlob } from '../../utils/download.util';
import { scheduleAfter } from '../../utils/schedule.util';
import { ContractToolsService } from '../contract-tools/contract-tools.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { SoundService } from '../sound/sound.service';
import { MergeProblem } from './models/mail-merge.model';

const FILE_ERRORS: Record<DataFileError, string> = {
  [DataFileError.Empty]: 'WORD_EDITOR_MERGE_ERR_EMPTY',
  [DataFileError.Unreadable]: 'WORD_EDITOR_MERGE_ERR_UNREADABLE',
  [DataFileError.Unsupported]: 'WORD_EDITOR_MERGE_ERR_XLS',
};

/**
 * Mail merge: the open template filled once per record of a CSV or Excel file, as the fill
 * preview fills it (conditional clauses, variable formats, amounts in words). The open document
 * is never changed; each contract is generated in place of the body and the body put back.
 */
@Injectable()
export class MailMergeService {
  private readonly session = inject(EditorSessionService);
  private readonly tools = inject(ContractToolsService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);

  readonly opened = signal(false);
  readonly fileName = signal<string | null>(null);
  readonly table = signal<MergeTable | null>(null);
  readonly reading = signal(false);
  /** Translation key of the last data file problem. */
  readonly error = signal<string | null>(null);
  readonly mapping = signal<MergeMapping>({});
  /** The record shown, from 0. */
  readonly record = signal(0);
  readonly output = signal<MergeOutput>(MergeOutput.Files);
  readonly nameColumn = signal<number | null>(null);
  readonly progress = signal<{ done: number; total: number } | null>(null);
  private stopped = false;

  /** Every key the template reads: placeholders, then the variables its conditional clauses test. */
  readonly keys = computed(() => {
    this.opened();
    const out = this.session.template().values.map(f => f.key);
    const doc = this.session.doc;
    for (const k of doc ? ruleVariables(doc.body) : []) if (!out.includes(k)) out.push(k);
    return out;
  });

  readonly values = computed(() => {
    const t = this.table();
    return t ? recordValues(t.rows[this.record()] ?? [], this.mapping()) : {};
  });

  readonly matched = computed(() => this.keys().filter(k => this.mapping()[k] != null).length);
  readonly blanks = computed(() => {
    const t = this.table();
    return t ? blanks(t, this.mapping()) : new Map<string, number>();
  });

  /** Values of the shown record that break their variable's rules. */
  readonly problems = computed(() => this.problemsOf(this.values()));

  /** Records with at least one value that breaks its variable's rules. */
  readonly invalidRecords = computed(() => {
    const t = this.table();
    if (!t) return [];
    const map = this.mapping();
    return t.rows.flatMap((row, i) => (this.problemsOf(recordValues(row, map)).length ? [i] : []));
  });

  request(): void {
    if (!this.session.doc) return;
    if (!this.keys().length) return void this.feedback.info('WORD_EDITOR_MSG_MERGE_NO_FIELDS');
    this.opened.set(true);
  }

  close(): void {
    if (this.progress()) return this.cancel();
    this.opened.set(false);
    this.session.focus();
  }

  async choose(file: File): Promise<void> {
    this.reading.set(true);
    this.error.set(null);
    try {
      const table = await readDataFile(file);
      this.table.set(table);
      this.fileName.set(file.name);
      this.mapping.set(autoMapping(this.keys(), table.columns));
      this.record.set(0);
      this.nameColumn.set(table.columns.length ? 0 : null);
    } catch (err) {
      this.error.set(err instanceof DataFileFailure ? FILE_ERRORS[err.code] : 'WORD_EDITOR_MERGE_ERR_UNREADABLE');
    } finally {
      this.reading.set(false);
    }
  }

  clearFile(): void {
    this.table.set(null);
    this.fileName.set(null);
    this.mapping.set({});
    this.error.set(null);
  }

  setColumn(key: string, column: number | null): void {
    this.mapping.update(m => ({ ...m, [key]: column }));
  }

  show(index: number): void {
    const n = this.table()?.rows.length ?? 0;
    if (n) this.record.set(Math.min(n - 1, Math.max(0, index)));
  }

  cancel(): void {
    this.stopped = true;
  }

  /** Generates every record and downloads them; the open document is left as it was. */
  async merge(): Promise<void> {
    const { doc, editor, view } = this.session;
    const table = this.table();
    if (!doc || !editor || !table || this.progress()) return;
    if (doc.previewing) this.tools.endPreview();
    if (editor.story) view?.exitStory();
    const changes = editor.changes;
    const dirty = this.session.dirty();
    const total = table.rows.length;
    const names = recordFileNames(table, this.nameColumn(), baseName(this.session.fileName()));
    const combined = this.output() === MergeOutput.Combined;
    const records: Block[][] = [];
    this.stopped = false;
    this.progress.set({ done: 0, total });
    try {
      const JSZip = combined ? null : await loadZip();
      const zip = JSZip ? new JSZip() : null;
      for (let i = 0; i < total && !this.stopped; i++) {
        const values = recordValues(table.rows[i], this.mapping());
        doc.beginPreview(applyRules(doc.body, values));
        editor.setStory(null);
        fillBlocks(doc.body, [this.tools.formatted(values)], editor);
        editor.rewriteAmounts(values);
        if (combined) records.push(doc.body);
        else zip!.file(names[i], await doc.saveCopy(doc.body), { compression: 'STORE' });
        doc.endPreview();
        editor.setStory(null);
        this.progress.set({ done: i + 1, total });
        await new Promise<void>(resolve => scheduleAfter(resolve, 0));
      }
      if (this.stopped) return void this.feedback.info('WORD_EDITOR_MSG_MERGE_STOPPED');
      const base = `${baseName(this.session.fileName())} - ${(this.fileName() ?? 'merge').replace(/\.[^.]+$/, '')}`;
      if (combined) {
        const blob = await doc.saveCopy(joinRecords(records));
        downloadBlob(blob, `${base}.docx`);
      } else downloadBlob(await zip!.generateAsync({ type: 'blob', mimeType: 'application/zip' }), `${base}.zip`);
      this.sound.play(Cue.Success);
      this.feedback.success('WORD_EDITOR_MSG_MERGE_DONE', { count: total });
      this.opened.set(false);
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_MERGE_ERR_FAILED');
    } finally {
      doc.endPreview();
      editor.setStory(null);
      editor.changes = changes;
      this.session.dirty.set(dirty);
      this.progress.set(null);
      view?.relayout();
    }
  }

  private problemsOf(values: Record<string, string>): MergeProblem[] {
    const out: MergeProblem[] = [];
    for (const key of this.keys()) {
      const spec = this.tools.spec(key);
      const error = spec ? validateValue(spec, values[key] ?? '') : null;
      if (error) out.push({ key, error });
    }
    return out;
  }
}
