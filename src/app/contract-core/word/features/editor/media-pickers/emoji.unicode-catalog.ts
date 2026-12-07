import { codeLabel, flagEmojiChars, isPickerEmoji } from '../../../engine/special-chars';
import type { EmojiCategory, EmojiItem } from './emoji.data.types';

/** Ranges scanned for every pickable Extended_Pictographic character. */
const SCAN_RANGES: readonly (readonly [number, number])[] = [
  [0x2300, 0x23ff],
  [0x2600, 0x26ff],
  [0x2700, 0x27bf],
  [0x2b00, 0x2bff],
  [0x1f000, 0x1faff],
];

/** Extra code points merged into each picker tab (curated items stay; gaps are filled from Unicode). */
const TAB_RANGES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  smileys: [[0x1f600, 0x1f64f], [0x1f910, 0x1f96f]],
  gestures: [
    [0x1f440, 0x1f465],
    [0x1f645, 0x1f64f],
    [0x1f446, 0x1f450],
    [0x1f90c, 0x1f93e],
    [0x1faf0, 0x1faf8],
  ],
  hearts: [
    [0x2763, 0x2764],
    [0x1f493, 0x1f49f],
    [0x1f5a4, 0x1f5a4],
    [0x1f90d, 0x1f90e],
    [0x1f9e1, 0x1f9e1],
  ],
  animals: [[0x1f400, 0x1f43f], [0x1f980, 0x1f9ae]],
  food: [
    [0x1f32d, 0x1f37f],
    [0x1f950, 0x1f96f],
    [0x2615, 0x2615],
    [0x1f9c0, 0x1f9c2],
  ],
  travel: [[0x1f680, 0x1f6ff], [0x1f3e0, 0x1f3ff], [0x2708, 0x2708], [0x1f6e0, 0x1f6ec]],
  activities: [[0x1f3a0, 0x1f3fa], [0x26bd, 0x26be], [0x1f947, 0x1f94f]],
  objects: [[0x1f4a0, 0x1f4ff], [0x1f50a, 0x1f5ff], [0x1f9e0, 0x1f9ff], [0x1fa70, 0x1fa8c]],
  symbols: [
    [0x2600, 0x26ff],
    [0x2700, 0x27bf],
    [0x2b50, 0x2b55],
    [0x23e9, 0x23fa],
    [0x3297, 0x3299],
  ],
  work: [[0x1f4bc, 0x1f4e5], [0x2328, 0x2328], [0x1f5a5, 0x1f5b2]],
};

function charsInRanges(ranges: readonly (readonly [number, number])[]): readonly string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const [from, to] of ranges) {
    for (let cp = from; cp <= to; cp++) {
      const char = String.fromCodePoint(cp).normalize('NFC');
      if (seen.has(char) || !isPickerEmoji(char)) continue;
      seen.add(char);
      out.push(char);
    }
  }
  return out;
}

function allUnicodeEmojis(): readonly string[] {
  return charsInRanges(SCAN_RANGES);
}

function itemFor(char: string, curated: ReadonlyMap<string, EmojiItem>): EmojiItem {
  const key = char.normalize('NFC');
  const hit = curated.get(key) ?? curated.get(char);
  if (hit) return hit;
  const label = codeLabel(char);
  return { char: key, name: label, keywords: [label.toLowerCase(), 'emoji'] };
}

function mergeCategory(
  cat: EmojiCategory,
  curated: ReadonlyMap<string, EmojiItem>,
  extraRanges: readonly (readonly [number, number])[] | undefined
): EmojiCategory {
  const extra = extraRanges ? [...charsInRanges(extraRanges)] : [];
  const seen = new Set<string>();
  const items: EmojiItem[] = [];
  const push = (i: EmojiItem) => {
    const k = i.char.normalize('NFC');
    if (!isPickerEmoji(k) || seen.has(k)) return;
    seen.add(k);
    items.push({ ...i, char: k });
  };
  for (const i of cat.items) push(i);
  for (const c of extra) push(itemFor(c, curated));
  return { ...cat, items };
}

/** Curated tabs plus an All tab, flag sequences, and Unicode fill for each category. */
export function expandEmojiCategories(base: readonly EmojiCategory[]): readonly EmojiCategory[] {
  const curated = new Map<string, EmojiItem>();
  for (const cat of base) for (const item of cat.items) curated.set(item.char.normalize('NFC'), item);

  const flags: EmojiItem[] = flagEmojiChars().map(char => itemFor(char, curated));

  const expanded = base.map(cat =>
    mergeCategory(cat, curated, TAB_RANGES[cat.id])
  );

  const allItems: EmojiItem[] = [];
  const allSeen = new Set<string>();
  for (const c of [...allUnicodeEmojis(), ...flagEmojiChars()]) {
    const item = itemFor(c, curated);
    const k = item.char.normalize('NFC');
    if (allSeen.has(k)) continue;
    allSeen.add(k);
    allItems.push(item);
  }

  const allTab: EmojiCategory = {
    id: 'all',
    labelKey: 'EMOJI_CAT_ALL',
    icon: '🌐',
    items: allItems,
  };

  const flagsTab: EmojiCategory = {
    id: 'flags',
    labelKey: 'EMOJI_CAT_FLAGS',
    icon: '🏳️',
    items: flags,
  };

  return [allTab, ...expanded, flagsTab];
}