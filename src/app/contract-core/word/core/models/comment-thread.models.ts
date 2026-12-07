export interface ThreadReply {
  id: string;
  author: string;
  date: string;
  text: string;
  /** Changed in this session; Word keeps no such flag. */
  edited: boolean;
}

/** Where a balloon's range starts, in the scroll coordinates of the pages. */
export interface BalloonAnchor {
  /** Top of the anchor line, the anchor's x, the line's middle and the page's left edge. */
  top: number;
  x: number;
  mid: number;
  pageLeft: number;
}

/** A top-level comment with its replies, as the cards and the panel show it. */
export interface ThreadView extends ThreadReply {
  done: boolean;
  quote: string;
  replies: ThreadReply[];
}

/** A comment on the page: the thread and its anchor. */
export interface Thread extends ThreadView, BalloonAnchor {}

/** A comment being written, before it exists in the document. */
export interface Draft extends BalloonAnchor {
  quote: string;
}

/** Where the floating "add comment" button sits beside a selection, in scroll coordinates. */
export interface QuickAddSpot {
  top: number;
  x: number;
}

export interface CommentEdit {
  id: string;
  text: string;
}

export interface CommentResolve {
  id: string;
  done: boolean;
}

/** The "@name" being typed in a comment box: where it starts and what is typed after the @. */
export interface MentionQuery {
  start: number;
  query: string;
}

/** A piece of comment text: plain text, or a mention of a known person. */
export interface MentionSegment {
  text: string;
  mention: boolean;
}
