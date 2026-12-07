import { WidgetRotation } from '../enums/interactive-widget-rotation.enum';

export interface UprightBox {
  width: number;
  height: number;
  matrix: number[] | undefined;
  rotation: WidgetRotation;
}
