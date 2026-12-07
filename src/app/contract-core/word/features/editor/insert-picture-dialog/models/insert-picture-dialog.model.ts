import { CropGesture } from '../../../../core/enums/picture-size-side.enum';
import { CropHandle } from '../../../../core/enums/crop-handle.enum';
import type { CropRect, Size } from './index';

export interface Source {
  file: File;
  url: string;
  bitmap: ImageBitmap;
  size: Size;
  alpha: boolean;
}

export interface Drag {
  mode: CropHandle | CropGesture;
  id: number;
  x: number;
  y: number;
  crop: CropRect;
  pan: { x: number; y: number };
  frame: DOMRect;
}
