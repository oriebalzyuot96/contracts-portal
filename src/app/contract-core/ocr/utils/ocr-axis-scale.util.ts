import type { OcrLine } from '../models/ocr-line.model';

/** A number read from axis text: Latin or Arabic-Indic digits, thousands commas, a decimal point or comma. */
export function parseAxisNumber(text: string): number | null {
  const latin = text
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .trim();
  if (!/^-?\d{1,3}(,\d{3})*(\.\d+)?%?$|^-?\d+(\.\d+)?%?$/.test(latin)) return null;
  return Number(latin.replace(/,/g, '').replace('%', ''));
}

export interface AxisScale {
  /** value = slope * pixel + intercept */
  readonly slope: number;
  readonly intercept: number;
}

/**
 * Fits value against pixel position by least squares through the numeric labels found next to an
 * axis. `position` picks the pixel coordinate of a label (its centre y for a vertical axis). Needs
 * two labels at different positions and values; returns null otherwise.
 */
export function fitAxisScale(labels: readonly OcrLine[], position: (line: OcrLine) => number): AxisScale | null {
  const points: [number, number][] = [];
  for (const line of labels) {
    const value = parseAxisNumber(line.text);
    if (value !== null) points.push([position(line), value]);
  }
  if (points.length < 2) return null;
  const n = points.length;
  const meanX = points.reduce((sum, p) => sum + p[0], 0) / n;
  const meanY = points.reduce((sum, p) => sum + p[1], 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const [x, y] of points) {
    sxx += (x - meanX) ** 2;
    sxy += (x - meanX) * (y - meanY);
  }
  if (sxx === 0 || sxy === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: meanY - slope * meanX };
}
