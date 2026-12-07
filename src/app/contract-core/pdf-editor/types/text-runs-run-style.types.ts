import { type TextStyle } from '../models/text-edit-text-style.model';
import { RunStyleKey } from '../enums/run-style-key.enum';

/** The formatting a piece of text inside one box can have on its own, as Word's character formatting. */
export type RunStyle = Pick<TextStyle, RunStyleKey>;
