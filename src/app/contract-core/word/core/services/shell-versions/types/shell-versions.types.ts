import type { EditorMode } from '../../../enums/editor-mode.enum';

/** Opens bytes as the editor's document, as the shell's own `load` does. */
export type DocumentLoader = (data: ArrayBuffer, name: string, mode: EditorMode) => Promise<void>;
