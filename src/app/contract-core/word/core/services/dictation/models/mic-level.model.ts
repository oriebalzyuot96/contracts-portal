/** A live microphone input: how loud it is now (0 to 1), and how to let it go. */
export interface LevelSource {
  level(): number;
  close(): void;
}
