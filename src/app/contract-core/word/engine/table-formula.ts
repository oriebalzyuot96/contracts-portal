/**
 * Word's table formulas: a cell's = field (for example `=SUM(ABOVE) \# "#,##0.00"`) is a
 * formula over the table read as a sheet, A1 being the first cell of the first row. Formulas
 * may use the results of others, so a total row can add up subtotals.
 */
import { FormulaError, formatPicture, isFormulaError, sheetReader } from './formula';
import { Paragraph, cachedParagraphText, paragraphList, Table } from './model';
import { FieldSpan, fieldResult, fieldSpans, switchArg } from './references';
import { attr, child } from './xml';

/** An = field in a table cell, where it sits in the sheet. */
export interface TableFormula {
  col: number;
  row: number;
  p: Paragraph;
  field: FieldSpan;
}

export interface TableSheet {
  /** Each cell's text by grid column: its formula when it holds one, else what it shows. */
  cells: string[][];
  formulas: TableFormula[];
}

/** The expression of an = field code, without its switches. */
export function formulaOf(code: string): string | null {
  const body = code.trim();
  if (!body.startsWith('=')) return null;
  const cut = body.search(/\s\\[#*@!]/);
  return (cut < 0 ? body : body.slice(0, cut)).trim();
}

/** The table as a sheet. Cells spanning grid columns sit in their first column; merged-down cells are empty. */
export function tableSheet(table: Table): TableSheet {
  const cells: string[][] = [];
  const formulas: TableFormula[] = [];
  table.rows.forEach((row, r) => {
    const line: string[] = [];
    for (const cell of row.cells) {
      const col = line.length;
      const span = Math.max(1, Number(attr(child(cell.tcPr, 'gridSpan'), 'val')) || 1);
      const merge = child(cell.tcPr, 'vMerge');
      let text = '';
      if (!merge || attr(merge, 'val') === 'restart') {
        const shown: string[] = [];
        for (const p of paragraphList(cell.blocks)) {
          for (const field of fieldSpans(p)) {
            const expr = formulaOf(field.code);
            if (expr && field.sep >= 0) {
              formulas.push({ col, row: r, p, field });
              if (!text) text = expr;
            }
          }
          shown.push(cachedParagraphText(p));
        }
        if (!text) text = shown.join('\n').trim();
      }
      line.push(text, ...new Array<string>(span - 1).fill(''));
    }
    cells.push(line);
  });
  return { cells, formulas };
}

/** A formula's result as the field shows it: its \# picture applied, or the error. */
export function formulaText(value: number | null | FormulaError, code: string): string {
  if (isFormulaError(value)) return value;
  return formatPicture(value ?? 0, switchArg(code, '#'));
}

/** Whether any paragraph of the table holds an = field with a result. */
function hasFormula(table: Table): boolean {
  for (const p of paragraphList([table]))
    for (const field of fieldSpans(p)) if (field.sep >= 0 && formulaOf(field.code)) return true;
  return false;
}

/** The results the table's = fields should show that differ from what they show now. */
export function tableFormulaEdits(table: Table): { p: Paragraph; from: number; to: number; text: string }[] {
  if (!hasFormula(table)) return [];
  const { cells, formulas } = tableSheet(table);
  if (!formulas.length) return [];
  const value = sheetReader(cells);
  const edits: { p: Paragraph; from: number; to: number; text: string }[] = [];
  for (const f of formulas) {
    const text = formulaText(value(f.col, f.row), f.field.code);
    if (text !== fieldResult(f.p, f.field)) edits.push({ p: f.p, from: f.field.sep + 1, to: f.field.end, text });
  }
  return edits;
}

/** What a formula typed for the cell at (`col`, `row`) would show, for the Formula dialog's preview. */
export function previewFormula(table: Table, col: number, row: number, expr: string, picture: string | null): string {
  const { cells } = tableSheet(table);
  while (cells.length <= row) cells.push([]);
  while (cells[row].length <= col) cells[row].push('');
  cells[row][col] = expr.trim().startsWith('=') ? expr.trim() : `=${expr.trim()}`;
  const value = sheetReader(cells)(col, row);
  return isFormulaError(value) ? value : formatPicture(value ?? 0, picture);
}

/** The field code for a formula and an optional number picture. */
export function formulaCode(expr: string, picture: string | null): string {
  const body = expr.trim().startsWith('=') ? expr.trim() : `=${expr.trim()}`;
  return picture ? `${body} \\# "${picture.replace(/"/g, '\\"')}"` : body;
}

/** Word's suggestion for a new formula: the column above when it holds numbers, else the row to the left. */
export function suggestedFormula(table: Table, col: number, row: number): string {
  const { cells } = tableSheet(table);
  const above = cells.slice(0, row).some(line => /\d/.test(line[col] ?? ''));
  return above || col === 0 ? '=SUM(ABOVE)' : '=SUM(LEFT)';
}
