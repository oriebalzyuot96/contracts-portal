import { inject, Injectable } from '@angular/core';
import { previewFormula, suggestedFormula } from '../../../engine/table-formula';
import { Cue } from '../../enums/cue.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { SoundService } from '../sound/sound.service';

/**
 * Word's Table > Formula: an = field in a table cell that calculates over the table like a
 * spreadsheet (=SUM(ABOVE), =B2*C2, =ROUND(D5*0.15,2)). Results follow the table as it is
 * edited, and Update Fields recalculates every table.
 */
@Injectable()
export class TableFormulaService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);

  /** Opens the Formula dialog with Word's suggestion for the caret's cell. */
  open(): void {
    const editor = this.session.editor;
    if (!editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    const cell = editor.cellAt();
    if (!cell) return this.feedback.info('WORD_EDITOR_MSG_FORMULA_CELL');
    this.session.formulaDialog.set(suggestedFormula(cell.table, cell.grid, cell.rowIndex));
  }

  /** What the formula would show in the caret's cell, or null outside a table. */
  preview(expr: string, picture: string | null): string | null {
    const cell = this.session.editor?.cellAt();
    return cell && expr.trim() ? previewFormula(cell.table, cell.grid, cell.rowIndex, expr, picture) : null;
  }

  insert(expr: string, picture: string | null): boolean {
    let done = false;
    this.session.run(e => (done = e.insertTableFormula(expr, picture)));
    if (done) this.sound.play(Cue.Pop);
    return done;
  }
}
