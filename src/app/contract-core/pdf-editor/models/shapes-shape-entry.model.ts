import { ShapeType } from '../enums/shape-type.enum';
import { ShapeGroup } from '../enums/shapes-shape-group.enum';

/**
 * A shape the gallery offers. `legacy` ones are the original five, drawn by their own outline;
 * the rest are DrawingML presets, drawn from Word's preset outlines (`prst`).
 */
export interface ShapeEntry {
  readonly id: string;
  readonly group: ShapeGroup;
  readonly legacy?: ShapeType;
  readonly prst?: string;
  /** The preset whose outline is the thumbnail. */
  readonly thumb: string;
}
