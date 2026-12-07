import { GalleryCategory } from '../enums/gallery.enum';

/** A selection saved to "My content": its blocks as a WordprocessingML `w:body` fragment. */
export interface SavedPart {
  id: string;
  name: string;
  category: GalleryCategory;
  xml: string;
  /** The start of its text, for the preview and search. */
  text: string;
  savedAt: number;
}

/** A selection captured for saving, waiting for its name. */
export interface GalleryDraft {
  xml: string;
  text: string;
}
