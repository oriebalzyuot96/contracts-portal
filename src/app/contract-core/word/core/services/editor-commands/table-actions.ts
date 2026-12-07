import type { Editor } from '../../../engine/editor';
import { TableAlign } from '../../../engine/table-arrange';
import { TableAction } from '../../enums/editor-action.enum';
import { FeedbackService } from '../feedback/feedback.service';

/** How far the table indent buttons move the table, in twips (0.63 cm). */
const TABLE_INDENT_STEP = 360;

/** The table commands that change the document, run on the editor with the caret in a table. */
export function runTableEditorAction(e: Editor, action: string, feedback: FeedbackService): void {
  switch (action) {
    case TableAction.RowAbove:
      return e.rowInsert(false);
    case TableAction.RowBelow:
      return e.rowInsert(true);
    case TableAction.ColBefore:
      return e.columnInsert(false);
    case TableAction.ColAfter:
      return e.columnInsert(true);
    case TableAction.RowDelete:
      return e.rowDelete();
    case TableAction.ColDelete:
      return e.columnDelete();
    case TableAction.TableDelete:
      return e.tableDelete();
    case TableAction.Merge:
      return e.merge();
    case TableAction.Unmerge:
      return e.unmerge();
    case TableAction.Split:
      return e.cellSplit();
    case TableAction.Direction:
      return e.tableDirection();
    case TableAction.Header:
      return e.headerRow();
    case TableAction.HeaderRows:
      return e.tableHeaderRows();
    case TableAction.SelectRow:
      return void e.tableSelect('row');
    case TableAction.SelectColumn:
      return void e.tableSelect('column');
    case TableAction.SelectTable:
      return void e.tableSelect('table');
    case TableAction.DistributeColumns:
      return e.tableDistribute('columns');
    case TableAction.DistributeRows:
      return e.tableDistribute('rows');
    case TableAction.AutoFit:
      return e.tableAutoFit();
    case TableAction.AlignStart:
      return e.tableAlignment(TableAlign.Start);
    case TableAction.AlignCenter:
      return e.tableAlignment(TableAlign.Center);
    case TableAction.AlignEnd:
      return e.tableAlignment(TableAlign.End);
    case TableAction.IndentMore:
      return e.tableIndentBy(TABLE_INDENT_STEP);
    case TableAction.IndentLess:
      return e.tableIndentBy(-TABLE_INDENT_STEP);
    case TableAction.RowBreakAllow:
      return e.tableRowsBreak(true);
    case TableAction.RowBreakKeep:
      return e.tableRowsBreak(false);
    case TableAction.TextAcross:
      return e.tableTextDirection('lrTb');
    case TableAction.TextDown:
      return e.tableTextDirection('tbRl');
    case TableAction.TextUp:
      return e.tableTextDirection('btLr');
    case TableAction.SplitTable:
      if (!e.tableSplit()) feedback.info('WORD_EDITOR_MSG_TABLE_SPLIT_FIRST');
      return;
    case TableAction.MergeNext:
      if (!e.tableMergeNext()) feedback.info('WORD_EDITOR_MSG_TABLE_MERGE_NONE');
      return;
    case TableAction.Borders:
      return e.tableBorders(true);
    case TableAction.NoBorders:
      return e.tableBorders(false);
  }
}
