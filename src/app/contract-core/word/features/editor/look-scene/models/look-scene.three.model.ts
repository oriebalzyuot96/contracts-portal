/** Colours the scene takes from the editor's tokens at run time, as CSS colour strings. */
export interface SceneColours {
  accent: string;
  accent2: string;
  paper: string;
  ink: string;
  line: string;
}

export interface SheetsScene {
  /** Draws one frame at `time` seconds; `busy` makes the sheets drift and turn faster, for opening. */
  render(time: number, busy: boolean): void;
  resize(width: number, height: number): void;
  dispose(): void;
}
