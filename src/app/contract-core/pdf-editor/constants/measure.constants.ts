import { MeasureUnit } from '../enums/measure-unit.enum';

export const MEASURE_UNITS: readonly MeasureUnit[] = [
  MeasureUnit.Millimetre,
  MeasureUnit.Centimetre,
  MeasureUnit.Metre,
  MeasureUnit.Inch,
  MeasureUnit.Point,
];

/** The farthest a click is pulled to a text end, in points on the page. */
export const SNAP_RADIUS_POINTS = 8;
