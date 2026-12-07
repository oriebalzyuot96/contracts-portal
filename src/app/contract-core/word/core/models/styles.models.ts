import type { ListSpec } from '../../engine/list-defs';
import { ListGallery } from '../enums/styles.enum';

/** Opens the style dialog: a new style from the formatting at the caret, or an existing style. */
export interface StyleDialogRequest {
  id: string | null;
}

/** Opens the list definition dialog with the definition to start from. */
export interface ListDialogRequest {
  gallery: ListGallery;
  spec: ListSpec;
}

/** One level of a library list: the number format and text; a style links the level to it. */
export interface PresetLevel {
  format: string;
  text: string;
  style?: string | null;
}

/** An entry of a list gallery's library. */
export interface ListPreset {
  id: string;
  gallery: ListGallery;
  multi: boolean;
  levels: PresetLevel[];
}

/** A list definition used lately, shown first in its gallery. */
export interface RecentList {
  gallery: ListGallery;
  spec: ListSpec;
}
