import { PX_PER_CM } from './constants/shape-dialog.constants';
export const pxToCm = (px: number) => Math.round((px / PX_PER_CM) * 100) / 100;
export const cmToPx = (cm: number) => cm * PX_PER_CM;
