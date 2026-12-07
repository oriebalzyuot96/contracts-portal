import { inject, Injectable } from '@angular/core';
import { lockedSpans } from '../../../engine/clause-lock';
import { cachedParagraphText, paragraphList } from '../../../engine/model';
import { sectionSpan } from '../../../engine/section-move';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import type { LibraryClause } from './models/clause-library.model';

const PREVIEW_CHARS = 160;
const WORDS = /[\p{L}\p{N}]+/gu;
const BLANKS = /[\t\n￼]/g;

/**
 * The clause library. This document's clauses are listed here and can be found and opened; the
 * company library and sharing a clause into it need the server, so `isAvailable` stays false and
 * those actions say they are coming.
 */
@Injectable()
export class ClauseLibraryService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  readonly isAvailable = false;

  /** Top-level headings with the text of their section, in order. */
  documentClauses(): LibraryClause[] {
    const ed = this.session.editor;
    if (!ed) return [];
    const body = ed.doc.body;
    const lockedPids = new Set(lockedSpans(body).map(s => s.from.pid));
    // Per top-level block, counted once; a section is a range of blocks, so its totals are differences of prefix sums.
    const words = [0];
    const lockedBlocks = [0];
    const texts: string[] = [];
    for (const b of body) {
      const paras = paragraphList([b]);
      const text = paras
        .map(cachedParagraphText)
        .join(' ')
        .replace(BLANKS, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      texts.push(text);
      words.push(words[words.length - 1] + (text.match(WORDS)?.length ?? 0));
      lockedBlocks.push(lockedBlocks[lockedBlocks.length - 1] + (paras.some(p => lockedPids.has(p.id)) ? 1 : 0));
    }
    const out: LibraryClause[] = [];
    body.forEach((b, i) => {
      if (b.type !== 'p') return;
      const title = cachedParagraphText(b).replace(BLANKS, ' ').trim();
      const span = title ? sectionSpan(body, i, p => ed.headingLevel(p)) : null;
      if (!span) return;
      const [from, to] = [span[0] + 1, span[1]];
      let preview = '';
      for (let k = from; k < to && preview.length <= PREVIEW_CHARS; k++)
        if (texts[k]) preview += (preview ? ' ' : '') + texts[k];
      out.push({
        pid: b.id,
        title,
        preview: preview.length > PREVIEW_CHARS ? preview.slice(0, PREVIEW_CHARS) + '…' : preview,
        words: words[to] - words[from],
        locked: lockedPids.has(b.id) || lockedBlocks[to] - lockedBlocks[from] > 0,
      });
    });
    return out;
  }

  /** Puts the caret on the clause's heading. */
  open(pid: number): void {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    if (editor.story) view.exitStory();
    view.revealAtTop(editor.para(pid));
  }

  /** Sharing a clause with the company library: needs the server. */
  share(clause: LibraryClause): boolean {
    void clause;
    this.feedback.info('WORD_EDITOR_MSG_NEEDS_SERVER');
    return this.isAvailable;
  }

  /** Loading the company library: needs the server. */
  loadCompany(): boolean {
    this.feedback.info('WORD_EDITOR_MSG_NEEDS_SERVER');
    return this.isAvailable;
  }
}
