import type { ControlKind, ControlOption, ControlProps } from '../../../../engine/content-controls';
import type { Pos } from '../../../../engine/model';

/** The control dialog: adding a list, filling a list or date control at `pos`, or its properties. */
export type ControlRequest =
  | { mode: 'insert-list' }
  | { mode: 'pick'; pos: Pos; title: string; options: ControlOption[]; current: string }
  | { mode: 'date'; pos: Pos; title: string; date: string }
  | { mode: 'properties'; pos: Pos; kind: ControlKind; props: ControlProps };
