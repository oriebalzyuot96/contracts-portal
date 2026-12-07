import { type ShapeEntry } from './shapes-shape-entry.model';

export interface GalleryItem {
  readonly entry: ShapeEntry;
  readonly name: string;
  readonly thumb: string;
}
