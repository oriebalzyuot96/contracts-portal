enum GifRendition {
  Downsized = 'giphy-downsized.gif',
  Fixed200 = '200.gif',
}
export interface GifItem {
  readonly id: string;
  readonly url: string;
  readonly previewUrl: string;
  readonly label: string;
  readonly keywords: readonly string[];
}
function gif(
  id: string,
  label: string,
  keywords: readonly string[],
  rendition: GifRendition = GifRendition.Downsized,
): GifItem {
  return {
    id,
    url: `https://media.giphy.com/media/${id}/${rendition}`,
    previewUrl: `https://media.giphy.com/media/${id}/200w.gif`,
    label,
    keywords,
  };
}
const RAW_GIF_ITEMS: readonly GifItem[] = [
  gif('111ebonMs90YLu', 'thumbs up', [
    'like',
    'ok',
    'good',
    'yes',
    'agree',
    'تمام',
    'ممتاز',
    'موافق',
    'لايك',
  ]),
  gif('xT9IgG50Fb7Mi0prBC', 'wave', [
    'hello',
    'hi',
    'bye',
    'goodbye',
    'مرحبا',
    'هلا',
    'سلام',
    'باي',
  ]),
  gif('ASd0Ukj0y3qMM', 'hi', ['hello', 'wave', 'greeting', 'مرحبا', 'اهلا', 'هاي']),
  gif(
    'hvRJCLFzcasrR4ia7z',
    'hand wave',
    ['hello', 'hi', 'bye', 'wave', 'مرحبا', 'سلام'],
    GifRendition.Fixed200,
  ),
  gif('7rj2ZgttvgomY', 'applause', ['clap', 'bravo', 'well done', 'تصفيق', 'برافو', 'احسنت']),
  gif('l3q2XhfQ8oCkm1Ts4', 'standing ovation', [
    'applause',
    'clap',
    'bravo',
    'impressive',
    'تصفيق',
    'رائع',
  ]),
  gif('g9582DNuQppxC', 'cheers', [
    'congrats',
    'celebrate',
    'toast',
    'success',
    'مبروك',
    'نخب',
    'تهانينا',
  ]),
  gif('26u4cqiYI30juCOGY', 'winner', ['trophy', 'win', 'award', 'congrats', 'فوز', 'بطل', 'مبروك']),
  gif('26tOZ42Mg6pbTUPHW', 'fireworks', [
    'celebrate',
    'party',
    'launch',
    'احتفال',
    'العاب نارية',
    'مبروك',
  ]),
  gif('l0MYt5jPR6QX5pnqM', 'excited', [
    'yay',
    'happy',
    'dance',
    'celebrate',
    'متحمس',
    'فرحان',
    'يس',
  ]),
  gif('a5viI92PAF89q', 'thinking', ['hmm', 'idea', 'consider', 'wonder', 'بفكر', 'تفكير', 'امم']),
  gif('3o7btPCcdNniyf0ArS', 'calculating', [
    'math',
    'confused',
    'numbers',
    'budget',
    'حسابات',
    'محتار',
    'ميزانية',
  ]),
  gif('26ufdipQqU2lhNA4g', 'mind blown', ['wow', 'amazing', 'shocked', 'واو', 'مذهل', 'صدمة']),
  gif('XR9Dp54ZC4dji', 'surprised', ['wow', 'shocked', 'omg', 'what', 'مصدوم', 'شو', 'معقول']),
  gif('9Ai5dIk8xvBm0', 'shocked', ['wow', 'omg', 'surprised', 'no way', 'صدمة', 'ولا', 'مستحيل']),
  gif('6yRVg0HWzgS88', 'facepalm', [
    'ugh',
    'annoyed',
    'seriously',
    'frustrated',
    'يا ساتر',
    'عنجد',
    'زهقان',
  ]),
  gif(
    '3o7527pa7qs9kCG78A',
    'why',
    ['frustrated', 'angry', 'no', 'ugh', 'ليش', 'ليه', 'زعلان'],
    GifRendition.Fixed200,
  ),
  gif('l41lFw057lAJQMwg0', 'panic', [
    'stress',
    'deadline',
    'scared',
    'oh no',
    'توتر',
    'ديدلاين',
    'خايف',
  ]),
  gif(
    'QMHoU66sBXqqLqYvGO',
    'this is fine',
    ['fire', 'bug', 'chaos', 'stress', 'deadline', 'كله تمام', 'مشكلة'],
    GifRendition.Fixed200,
  ),
  gif('13HgwGsXF0aiGY', 'on fire', ['fire', 'bug', 'panic', 'office', 'حريق', 'مشكلة', 'خلل']),
  gif('10JhviFuU2gWD6', 'lol', ['laugh', 'funny', 'haha', 'lmao', 'ضحك', 'هههه', 'مضحك']),
  gif('d2lcHJTG5Tscg', 'sad', ['cry', 'upset', 'sorry', 'tears', 'حزين', 'بكاء', 'زعلان']),
  gif('26FLdmIp6wJr91JAI', 'love', ['heart', 'like', 'cute', 'thanks', 'حب', 'قلب', 'شكرا']),
  gif('3oz8xIsloV7zOmt81G', 'thank you', [
    'thanks',
    'grateful',
    'appreciate',
    'cat',
    'شكرا',
    'مشكور',
    'يعطيك العافية',
  ]),
  gif(
    'LmNwrBhejkK9EFP504',
    'typing',
    ['working', 'busy', 'cat', 'code', 'laptop', 'بكتب', 'شغال', 'مشغول'],
    GifRendition.Fixed200,
  ),
  gif('3oKIPnAiaMCws8nOsE', 'working', [
    'typing',
    'busy',
    'cat',
    'laptop',
    'focus',
    'شغل',
    'مشغول',
    'بشتغل',
  ]),
  gif('mi6DsSSNKDbUY', 'launch', [
    'rocket',
    'ship',
    'go',
    'release',
    'deploy',
    'اطلاق',
    'صاروخ',
    'انطلاق',
  ]),
  gif('3oEjI6SIIHBdRxXI40', 'loading', [
    'wait',
    'please wait',
    'spinner',
    'processing',
    'انتظر',
    'تحميل',
    'لحظة',
  ]),
  gif('3o7abKhOpu0NwenH3O', 'happy', ['yay', 'glad', 'joy', 'سعيد', 'فرحان', 'مبسوط']),
  gif('l4pTfx2qLszoacZRS', 'dance', ['party', 'fun', 'happy', 'رقص', 'فرح']),
  gif('l2JehQ2GitHGdVG9y', 'hide', ['awkward', 'bye', 'leave', 'oops', 'اختفاء', 'محرج', 'باي']),
  gif('JIX9t2j0ZTN9S', 'typing', ['work', 'busy', 'writing', 'keyboard', 'اكتب', 'مشغول', 'شغل']),
  gif('LmNwrBhejkK9EFP504', 'cat at laptop', ['work', 'busy', 'remote', 'قطة', 'شغل']),
  gif('xT9IgzoKnwFNmISR8I', 'coding', [
    'code',
    'developer',
    'programming',
    'برمجة',
    'كود',
    'مبرمج',
  ]),
  gif('26BRv0ThflsHCqDrG', 'heart', ['love', 'like', 'thanks', 'قلب', 'حب']),
  gif('LdOyjZ7io5Msw', 'money', ['pay', 'paid', 'budget', 'cash', 'فلوس', 'مصاري', 'دفع']),
  gif('l0HlvtIPzPdt2usKs', 'party', ['celebrate', 'cheers', 'friends', 'حفلة', 'احتفال']),
  gif('kyLYXonQYYfwYDIeZl', 'party hat', ['birthday', 'celebrate', 'yay', 'عيد ميلاد', 'احتفال']),
  gif('hvRJCLFzcasrR4ia7z', 'hand wave', ['hello', 'hi', 'bye', 'wave', 'مرحبا', 'باي']),
  gif('dzaUX7CAG0Ihi', 'hello bear', ['hello', 'hi', 'greeting', 'مرحبا', 'اهلا']),
  gif('VbnUQpnihPSIgIXuZv', 'focused', ['work', 'serious', 'busy', 'تركيز', 'شغل']),
  gif('artj92V8o75VPL7AeQ', 'confetti', ['celebrate', 'congrats', 'yay', 'مبروك', 'احتفال']),
  gif('l46Cy1rHbQ92uuLXa', 'report', ['analytics', 'chart', 'data', 'progress', 'تقرير', 'بيانات']),
  gif('26gsjCZpPolPr3sBy', 'thanks a lot', ['thank you', 'thanks', 'grateful', 'شكرا', 'مشكور']),
  gif('xT0xeJpnrWC4XWblEk', 'smart idea', ['idea', 'think', 'clever', 'فكرة', 'ذكي']),
  gif('QMHoU66sBXqqLqYvGO', 'this is fine', ['fine', 'bug', 'fire', 'calm', 'تمام', 'مشكلة']),
  gif('BPJmthQ3YRwD6QqcVD', 'toast', ['cheers', 'congrats', 'celebrate', 'نخب', 'مبروك']),
  gif('YTbZzCkRQCEJa', 'celebrate', ['win', 'yay', 'king', 'party', 'احتفال', 'فوز']),
];
function uniqueByMedia(list: readonly GifItem[]): readonly GifItem[] {
  const byId = new Map<string, GifItem>();
  for (const item of list) {
    const prev = byId.get(item.id);
    byId.set(
      item.id,
      prev ? { ...prev, keywords: [...new Set([...prev.keywords, ...item.keywords])] } : item,
    );
  }
  return [...byId.values()];
}
export const GIF_ITEMS: readonly GifItem[] = uniqueByMedia(RAW_GIF_ITEMS);
export function gifLegacyId(item: GifItem): string {
  return item.label.replace(/\s+/g, '-');
}
export function searchGifs(query: string): readonly GifItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return GIF_ITEMS;
  return GIF_ITEMS.filter(
    (g) => g.label.includes(q) || g.keywords.some((k) => k.includes(q) || q.includes(k)),
  );
}
export enum GifCategory {
  All = 'all',
  Recent = 'recent',
  Reactions = 'reactions',
  Greetings = 'greetings',
  Celebrate = 'celebrate',
  Work = 'work',
}
export const GIF_CATEGORY_LABEL_KEYS: Readonly<Record<GifCategory, string>> = {
  [GifCategory.All]: 'GIF_CAT_ALL',
  [GifCategory.Recent]: 'GIF_CAT_RECENT',
  [GifCategory.Reactions]: 'GIF_CAT_REACTIONS',
  [GifCategory.Greetings]: 'GIF_CAT_GREETINGS',
  [GifCategory.Celebrate]: 'GIF_CAT_CELEBRATE',
  [GifCategory.Work]: 'GIF_CAT_WORK',
};
const CATEGORY_LABELS: Readonly<Partial<Record<GifCategory, readonly string[]>>> = {
  [GifCategory.Reactions]: [
    'thumbs up',
    'love',
    'lol',
    'mind blown',
    'surprised',
    'shocked',
    'facepalm',
    'sad',
    'happy',
    'heart',
    'hide',
    'this is fine',
  ],
  [GifCategory.Greetings]: [
    'wave',
    'hi',
    'hand wave',
    'hello bear',
    'thank you',
    'thanks a lot',
    'cheers',
    'toast',
  ],
  [GifCategory.Celebrate]: [
    'applause',
    'standing ovation',
    'winner',
    'fireworks',
    'excited',
    'launch',
    'dance',
    'party',
    'party hat',
    'confetti',
    'celebrate',
  ],
  [GifCategory.Work]: [
    'working',
    'typing',
    'coding',
    'cat at laptop',
    'focused',
    'report',
    'money',
    'smart idea',
    'thinking',
    'calculating',
    'loading',
    'on fire',
    'panic',
  ],
};
export function gifsInCategory(category: GifCategory): readonly GifItem[] {
  const labels = CATEGORY_LABELS[category];
  if (!labels) return GIF_ITEMS;
  return GIF_ITEMS.filter((g) => labels.includes(g.label));
}
export function gifStillUrl(item: GifItem): string {
  return item.previewUrl.replace(/\/200w\.gif$/, '/200w_s.gif');
}
