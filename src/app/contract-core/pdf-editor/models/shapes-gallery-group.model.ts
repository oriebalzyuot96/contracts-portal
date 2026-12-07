import { type ShapeGroup } from '../enums/shapes-shape-group.enum';
import type { GalleryItem } from './shapes-gallery-item.model';

export interface GalleryGroup {
  readonly group: ShapeGroup;
  readonly items: GalleryItem[];
}
