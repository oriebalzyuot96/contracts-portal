import type { Editor } from '../../engine/editor';
import { inlineLength } from '../../engine/model';
import { attr, child } from '../../engine/xml';

/**
 * The innermost complex field (begin, code, separate, result, end) whose result holds the caret, with
 * its code; null outside fields. The markers are hidden runs of the paragraph, so only fields that
 * start and end in the caret's paragraph are found.
 */
export function fieldAtCaret(ed: Editor): { code: string } | null {
  const caret = ed.sel.focus.off;
  const open: { start: number; code: string }[] = [];
  let off = 0;
  for (const inline of ed.currentPara().inlines) {
    if (inline.kind === 'hidden') {
      const mark = attr(child(inline.el, 'fldChar'), 'fldCharType');
      const instr = child(inline.el, 'instrText');
      if (mark === 'begin') open.push({ start: off, code: '' });
      else if (instr && open.length) open[open.length - 1].code += instr.textContent ?? '';
      else if (mark === 'end') {
        const field = open.pop();
        if (field && field.start <= caret && caret <= off) return { code: field.code.trim() };
      }
    }
    off += inlineLength(inline);
  }
  return null;
}
