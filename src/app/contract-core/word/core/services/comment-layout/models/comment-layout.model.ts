import type { Pos } from '../../../../engine/model';

export interface CommentSpan {
  id: string;
  from: Pos;
  to: Pos;
}
