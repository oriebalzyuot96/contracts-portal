import { ShapeType } from '../../enums/shape-type.enum';
import type { ShapeStyle } from '../../models/objects-shape-style.model';
import { presetPath } from '../../../word/engine/render/geometry';
import { ShapeGroup } from '../../enums/shapes-shape-group.enum';
import type { ShapeEntry } from '../../models/shapes-shape-entry.model';

const legacy = (id: ShapeType, group: ShapeGroup, thumb: string): ShapeEntry => ({
  id,
  group,
  legacy: id,
  thumb,
});
const preset = (id: string, group: ShapeGroup, prst = id): ShapeEntry => ({
  id,
  group,
  prst,
  thumb: prst,
});

export const SHAPE_CATALOGUE: readonly ShapeEntry[] = [
  legacy(ShapeType.Rect, ShapeGroup.Basic, 'rect'),
  legacy(ShapeType.Rounded, ShapeGroup.Basic, 'roundRect'),
  legacy(ShapeType.Ellipse, ShapeGroup.Basic, 'ellipse'),
  preset('triangle', ShapeGroup.Basic),
  preset('rtTriangle', ShapeGroup.Basic),
  preset('diamond', ShapeGroup.Basic),
  preset('parallelogram', ShapeGroup.Basic),
  preset('trapezoid', ShapeGroup.Basic),
  preset('pentagon', ShapeGroup.Basic),
  preset('hexagon', ShapeGroup.Basic),
  preset('octagon', ShapeGroup.Basic),
  preset('plus', ShapeGroup.Basic),
  preset('donut', ShapeGroup.Basic),
  preset('blockArc', ShapeGroup.Basic),
  legacy(ShapeType.Arrow, ShapeGroup.Arrows, 'rightArrow'),
  preset('rightArrow', ShapeGroup.Arrows),
  preset('leftArrow', ShapeGroup.Arrows),
  preset('upArrow', ShapeGroup.Arrows),
  preset('downArrow', ShapeGroup.Arrows),
  preset('leftRightArrow', ShapeGroup.Arrows),
  preset('homePlate', ShapeGroup.Arrows),
  preset('chevron', ShapeGroup.Arrows),
  preset('circularArrow', ShapeGroup.Arrows),
  preset('flowChartProcess', ShapeGroup.Flowchart, 'rect'),
  preset('flowChartAlternateProcess', ShapeGroup.Flowchart),
  preset('flowChartDecision', ShapeGroup.Flowchart),
  preset('flowChartInputOutput', ShapeGroup.Flowchart),
  preset('flowChartTerminator', ShapeGroup.Flowchart),
  preset('flowChartConnector', ShapeGroup.Flowchart),
  preset('flowChartExtract', ShapeGroup.Flowchart),
  legacy(ShapeType.Line, ShapeGroup.Lines, 'line'),
  preset('straightConnector1', ShapeGroup.Lines),
];
const LINE_PRESETS: ReadonlySet<string> = new Set(['line', 'straightConnector1']);

export function shapeEntry(id: string): ShapeEntry | undefined {
  return SHAPE_CATALOGUE.find(entry => entry.id === id);
}

/** The translation key naming a shape. */
export const shapeNameKey = (id: string): string => 'PDF_EDITOR_SHAPE_' + id;

/** The style a new shape of this catalogue entry starts with. */
export function shapeStyleFor(entry: ShapeEntry, base: ShapeStyle): ShapeStyle {
  if (entry.legacy) return { ...base, type: entry.legacy, preset: undefined, adjust: undefined };
  return {
    ...base,
    type: LINE_PRESETS.has(entry.prst!) ? ShapeType.Line : ShapeType.Rect,
    preset: entry.prst,
    adjust: undefined,
  };
}

/** Whether the preset is a stroke only (no inside to fill or type in). */
export const isLinePreset = (prst: string | undefined): boolean => !!prst && LINE_PRESETS.has(prst);

/** The outline of a preset in a `w` × `h` box, as SVG path data. */
export function presetOutline(
  prst: string,
  w: number,
  h: number,
  adjust: Readonly<Record<string, number>> | undefined
): string {
  return presetPath(prst, w, h, new Map(Object.entries(adjust ?? {})));
}

/** A search match: the shape's id, its name or its group name contains every typed word. */
export function matchesShape(entry: ShapeEntry, name: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${entry.id} ${name} ${entry.group}`.toLowerCase();
  return words.every(word => hay.includes(word));
}
