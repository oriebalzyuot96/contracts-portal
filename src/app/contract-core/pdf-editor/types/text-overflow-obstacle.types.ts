import type { TextBox } from '../models/text-edit-text-box.model';

/** What text growing downward must stay clear of: an edited box, or a line of the page not opened yet. */
export type OverflowObstacle = Pick<TextBox, 'id' | 'page' | 'rect' | 'kind'>;
