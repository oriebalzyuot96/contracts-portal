export interface EmojiItem {
  readonly char: string;
  readonly name: string;
  readonly keywords: readonly string[];
}
export interface EmojiCategory {
  readonly id: string;
  readonly labelKey: string;
  readonly icon: string;
  readonly items: readonly EmojiItem[];
}
