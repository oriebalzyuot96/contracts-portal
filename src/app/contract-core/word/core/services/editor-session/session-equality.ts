import type { Comment } from '../../../engine/comments';
import type {
  PlaceholderHit,
  TemplateField,
  TemplateOutline,
  TemplateRepeat,
} from '../../../engine/placeholders';
import type { Revision } from '../../../engine/revisions';
import type { CommentView, FormatState } from '../../models/editor.models';

/** The toolbar's formatting is the same state when every field is equal. */
export function sameFormat(a: FormatState, b: FormatState): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strike === b.strike &&
    a.highlight === b.highlight &&
    a.font === b.font &&
    a.size === b.size &&
    a.color === b.color &&
    a.style === b.style &&
    a.align === b.align &&
    a.rtl === b.rtl &&
    a.line === b.line &&
    a.bullet === b.bullet &&
    a.number === b.number
  );
}

function sameList<T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
  return true;
}

function sameHit(a: PlaceholderHit, b: PlaceholderHit): boolean {
  return (
    a.key === b.key && a.kind === b.kind && a.para === b.para && a.start === b.start && a.end === b.end
  );
}

function sameTemplateField(a: TemplateField, b: TemplateField): boolean {
  return a.key === b.key && a.count === b.count && sameHit(a.first, b.first);
}

function sameRepeat(a: TemplateRepeat, b: TemplateRepeat): boolean {
  return (
    sameTemplateField(a, b) && a.closed === b.closed && sameList(a.fields, b.fields, sameTemplateField)
  );
}

export function sameOutline(a: TemplateOutline, b: TemplateOutline): boolean {
  return sameList(a.values, b.values, sameTemplateField) && sameList(a.repeats, b.repeats, sameRepeat);
}

function sameRevision(a: Revision, b: Revision): boolean {
  return (
    a.key === b.key &&
    a.type === b.type &&
    a.author === b.author &&
    a.date === b.date &&
    a.text === b.text &&
    a.para === b.para &&
    a.start === b.start &&
    a.end === b.end &&
    a.wrap === b.wrap &&
    a.inline === b.inline &&
    a.row?.table === b.row?.table &&
    a.row?.index === b.row?.index
  );
}

export function sameRevisions(a: Revision[], b: Revision[]): boolean {
  return sameList(a, b, sameRevision);
}

function sameComment(a: Comment, b: Comment): boolean {
  return (
    a.id === b.id &&
    a.author === b.author &&
    a.initials === b.initials &&
    a.date === b.date &&
    a.text === b.text &&
    a.el === b.el &&
    a.paraId === b.paraId &&
    a.parent === b.parent &&
    a.done === b.done &&
    a.edited === b.edited
  );
}

/** Replies must be snapshots (not the document's live objects), or an in-place edit compares equal. */
export function sameCommentViews(a: CommentView[], b: CommentView[]): boolean {
  return sameList(
    a,
    b,
    (x, y) => sameComment(x, y) && x.quote === y.quote && sameList(x.replies, y.replies, sameComment)
  );
}

