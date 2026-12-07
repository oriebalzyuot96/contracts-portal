import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { ROTATION_SNAP_STEP } from './constants/field-rotation.constants';
import type { Point } from './models/field-rotation-point.model';
import type { ImageBasis } from './models/field-rotation-image-basis.model';

/** Only a stamp turns; every other field, pictures included, stays upright. */
const ROTATABLE_TYPES: ReadonlySet<FieldType> = new Set([FieldType.Stamp]);

const RIGHT_ANGLE = 90;
const HALF_TURN = 180;
const FULL_TURN = 360;
export function isRotatable(type: FieldType): boolean {
  return ROTATABLE_TYPES.has(type);
}

/** The angle in degrees, clockwise, wrapped into -180..180; anything not a number is upright. */
export function normalizeRotation(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const wrapped = ((((degrees + HALF_TURN) % FULL_TURN) + FULL_TURN) % FULL_TURN) - HALF_TURN;
  return wrapped === -HALF_TURN ? HALF_TURN : wrapped;
}

export function rotationOf(field: FieldInterfaceNew): number {
  return typeof field.rotation === 'number' ? normalizeRotation(field.rotation) : 0;
}

/** The angle of a pointer around a centre: 0 straight above it, growing clockwise. */
export function angleFromPointer(centre: Point, pointer: Point): number {
  const radians = Math.atan2(pointer.x - centre.x, centre.y - pointer.y);
  return (radians * HALF_TURN) / Math.PI;
}

export function snapRotation(degrees: number, step = ROTATION_SNAP_STEP): number {
  return normalizeRotation(Math.round(degrees / step) * step);
}

/**
 * The rotation while a handle is dragged: the angle the field started at plus how far the pointer
 * has turned around the centre, snapped to `ROTATION_SNAP_STEP` while Shift is held.
 */
export function rotationFromDrag(
  startRotation: number,
  startAngle: number,
  angle: number,
  snap: boolean
): number {
  const turned = normalizeRotation(startRotation + angle - startAngle);
  return snap ? snapRotation(turned) : turned;
}

/** The value typed into the Rotation input, kept to -180..180 and whole degrees. */
export function rotationFromInput(raw: number): number {
  return normalizeRotation(Math.round(raw));
}
/**
 * Where a picture of `width` x `height` centred at `centre` lies once turned `degrees` clockwise,
 * in shown-page space (y grows downwards). Upright it is the plain box.
 */
export function rotatedImageBasis(
  centre: Point,
  width: number,
  height: number,
  degrees: number
): ImageBasis {
  const left = centre.x - width / 2;
  const bottom = centre.y + height / 2;
  if (!normalizeRotation(degrees)) {
    return {
      origin: { x: left, y: bottom },
      across: { x: 1, y: 0 },
      up: { x: 0, y: -1 },
    };
  }
  const radians = (normalizeRotation(degrees) * Math.PI) / HALF_TURN;
  const cos = exactTrig(Math.cos(radians), normalizeRotation(degrees), true);
  const sin = exactTrig(Math.sin(radians), normalizeRotation(degrees), false);
  const turn = (x: number, y: number): Point => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const corner = turn(-width / 2, height / 2);
  return {
    origin: { x: centre.x + corner.x, y: centre.y + corner.y },
    across: { x: cos, y: sin },
    up: { x: sin, y: -cos },
  };
}

/** Right angles come out exact (no 6e-17 residue in the written matrix). */
function exactTrig(value: number, degrees: number, isCos: boolean): number {
  const abs = Math.abs(degrees);
  if (abs === 0) return isCos ? 1 : 0;
  if (abs === RIGHT_ANGLE) return isCos ? 0 : Math.sign(degrees);
  if (abs === HALF_TURN) return isCos ? -1 : 0;
  return value;
}
