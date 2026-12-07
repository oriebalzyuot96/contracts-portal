import { HistoryTarget } from './enums/history-target.enum';

/**
 * Which history an undo or redo press steps: while text editing has steps of its own (boxes added,
 * moved or removed and not applied yet) it steps those, never the applied changes of the document.
 */
export function historyTarget(textEditing: boolean, textCanStep: boolean): HistoryTarget {
  return textEditing && textCanStep ? HistoryTarget.Pending : HistoryTarget.Document;
}
