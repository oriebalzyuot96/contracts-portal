/**
 * Word's Insert Hyperlink dialog on the engine side: reads the link at the caret, and writes a
 * link with its text to display, its address (a web or mail address, or a place in this
 * document) and its ScreenTip, as one undo step.
 */
import { Editor } from './editor';
import { Paragraph, Pos, Wrap, inlineLength, paragraphText } from './model';
import { R_NS, attr } from './xml';

export interface LinkSpec {
  /** Text to display; empty keeps the selected text, or shows the address when nothing is selected. */
  text: string;
  /** An address already checked by `typedLink`; ignored when `anchor` is set. */
  url: string;
  /** A bookmark of this document. */
  anchor: string;
  /** The ScreenTip shown on hover. */
  tip: string;
  /** A heading of the body to point to: it gets a hidden _Ref bookmark, as Word gives it. */
  heading?: number;
}

export interface LinkInfo extends LinkSpec {
  /** The paragraph and character range the link covers. */
  pid: number;
  start: number;
  end: number;
}

const MAX_TIP = 255;

function hasWrap(w: Wrap | null, target: Wrap): boolean {
  for (let x = w; x; x = x.parent) if (x === target) return true;
  return false;
}

function rangeOf(p: Paragraph, wrap: Wrap): { start: number; end: number } {
  let off = 0;
  let start = -1;
  let end = -1;
  for (const inl of p.inlines) {
    const len = inlineLength(inl);
    if (hasWrap(inl.wrap, wrap)) {
      if (start < 0) start = off;
      end = off + len;
    }
    off += len;
  }
  return { start: Math.max(0, start), end: Math.max(0, end) };
}

/** The link at a position, with what the dialog edits; null outside a link. */
export function linkInfoAt(ed: Editor, pos: Pos = ed.sel.focus): LinkInfo | null {
  const link = ed.linkAt(pos);
  if (!link) return null;
  const p = ed.para(pos.pid);
  const { start, end } = rangeOf(p, link.wrap);
  const id = link.wrap.el.getAttributeNS(R_NS, 'id');
  return {
    pid: p.id,
    start,
    end,
    text: paragraphText(p).slice(start, end),
    url: (id && ed.doc.linkTarget(id)) || '',
    anchor: attr(link.wrap.el, 'anchor') ?? '',
    tip: attr(link.wrap.el, 'tooltip') ?? '',
  };
}

/** The text the dialog starts from: the link at the caret, or the selection when it is inside one paragraph. */
export function linkDraft(ed: Editor): LinkSpec & { editing: boolean; canSetText: boolean } {
  const at = linkInfoAt(ed);
  if (at) return { ...at, editing: true, canSetText: true };
  const one = ed.sel.anchor.pid === ed.sel.focus.pid;
  return {
    text: one ? ed.selectedText() : '',
    url: '',
    anchor: '',
    tip: '',
    editing: false,
    canSetText: one,
  };
}

/**
 * Writes the link: over the link at the caret (replacing it), over the selection, or as new text
 * at the caret. False when there is no target, or the selection spans paragraphs.
 */
export function applyLinkSpec(ed: Editor, spec: LinkSpec): boolean {
  const toHeading = spec.heading !== undefined && !ed.story;
  let anchor = toHeading ? '' : spec.anchor.trim();
  const url = anchor || toHeading ? '' : spec.url.trim();
  if (!anchor && !url && !toHeading) return false;
  const existing = linkInfoAt(ed);
  if (!existing && ed.sel.anchor.pid !== ed.sel.focus.pid) return false;
  const tip = spec.tip.trim().slice(0, MAX_TIP);
  const line = spec.text.replace(/[\r\n]+/g, ' ');
  ed.group(() => {
    if (toHeading) anchor = ed.headingBookmark(spec.heading!);
    if (existing) {
      ed.setSelection({ pid: existing.pid, off: existing.start });
      ed.removeLink();
      ed.setSelection(
        { pid: existing.pid, off: existing.start },
        { pid: existing.pid, off: existing.end }
      );
    }
    const current = ed.collapsed ? '' : ed.selectedText();
    const text = line.trim() ? line : current || url || anchor;
    if (text !== current) {
      ed.insertText(text, '');
      const end = ed.sel.focus;
      ed.setSelection({ pid: end.pid, off: end.off - text.length }, end);
    }
    ed.setLink(url, { anchor, tip });
    ed.setSelection(ed.sel.focus);
  });
  return true;
}

/** The places in this document a link can point to: its headings and its bookmarks. */
export function linkTargets(ed: Editor): {
  headings: { pid: number; level: number; text: string }[];
  bookmarks: { name: string; text: string }[];
} {
  return {
    headings: ed.headings().filter(h => h.text.trim()),
    bookmarks: ed.bookmarkList(),
  };
}
