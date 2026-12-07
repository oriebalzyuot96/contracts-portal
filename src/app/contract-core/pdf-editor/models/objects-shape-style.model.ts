import { ShapeType } from '../enums/shape-type.enum';

/** How a shape is drawn. Colours are #rrggbb; `fill` null leaves it hollow. Widths are points. */
export interface ShapeStyle {
  readonly type: ShapeType;
  readonly fill: string | null;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dashed: boolean;
  /** A DrawingML preset outline (Word's shape list) in place of the `type`'s own drawing. */
  readonly preset?: string;
  /** Adjust values of the preset by name (corner size, head size...), as in DrawingML. */
  readonly adjust?: Readonly<Record<string, number>>;
  /** 0 to 1; missing means opaque. */
  readonly opacity?: number;
  readonly flipH?: boolean;
  readonly flipV?: boolean;
  /** Degrees clockwise about the middle of the box; missing means upright. */
  readonly rotation?: number;
}
