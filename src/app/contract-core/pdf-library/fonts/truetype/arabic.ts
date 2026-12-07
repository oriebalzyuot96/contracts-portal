/**
 * Arabic joining (Unicode ArabicShaping.txt, condensed), the contextual form of each letter, and
 * the Presentation Forms-B fallback for fonts without GSUB Arabic features.
 */
import { ArabicForm } from '../../enums/fonts-arabic-form.enum';
import { JoiningType } from '../../enums/fonts-joining-type.enum';

const { DualJoining: D, RightJoining: R, NonJoining: U, JoinCausing: C } = JoiningType;

// prettier-ignore
const JOINING_RANGES: readonly [number, number, JoiningType][] = [
  [0x0620, 0x0620, D], [0x0621, 0x0621, U], [0x0622, 0x0625, R], [0x0626, 0x0626, D],
  [0x0627, 0x0627, R], [0x0628, 0x0628, D], [0x0629, 0x0629, R], [0x062a, 0x062e, D],
  [0x062f, 0x0632, R], [0x0633, 0x063f, D], [0x0640, 0x0640, C], [0x0641, 0x0647, D],
  [0x0648, 0x0648, R], [0x0649, 0x064a, D], [0x066e, 0x066f, D], [0x0671, 0x0673, R],
  [0x0674, 0x0674, U], [0x0675, 0x0677, R], [0x0678, 0x0687, D], [0x0688, 0x0699, R],
  [0x069a, 0x06bf, D], [0x06c0, 0x06c0, R], [0x06c1, 0x06c2, D], [0x06c3, 0x06cb, R],
  [0x06cc, 0x06cc, D], [0x06cd, 0x06cd, R], [0x06ce, 0x06ce, D], [0x06cf, 0x06cf, R],
  [0x06d0, 0x06d1, D], [0x06d2, 0x06d3, R], [0x06d5, 0x06d5, R], [0x06ee, 0x06ef, R],
  [0x06fa, 0x06fc, D], [0x06ff, 0x06ff, D], [0x0750, 0x0758, D], [0x0759, 0x075b, R],
  [0x075c, 0x076a, D], [0x076b, 0x076c, R], [0x076d, 0x0770, D], [0x0771, 0x0771, R],
  [0x0772, 0x0772, D], [0x0773, 0x0774, R], [0x0775, 0x0777, D], [0x0778, 0x0779, R],
  [0x077a, 0x077f, D], [0x08a0, 0x08a9, D], [0x08aa, 0x08ac, R], [0x08ad, 0x08ad, U],
  [0x08ae, 0x08ae, R], [0x08af, 0x08b0, D], [0x08b1, 0x08b2, R], [0x08b3, 0x08c8, D],
];

/** Nonspacing marks used with Arabic (and the general combining blocks). */
// prettier-ignore
const MARK_RANGES: readonly [number, number][] = [
  [0x0300, 0x036f], [0x0483, 0x0489], [0x0591, 0x05bd], [0x05bf, 0x05bf], [0x05c1, 0x05c2], [0x05c4, 0x05c5], [0x05c7, 0x05c7],
  [0x0610, 0x061a], [0x064b, 0x065f], [0x0670, 0x0670], [0x06d6, 0x06dc], [0x06df, 0x06e4], [0x06e7, 0x06e8], [0x06ea, 0x06ed],
  [0x08d3, 0x08e1], [0x08e3, 0x08ff], [0x1ab0, 0x1aff], [0x1dc0, 0x1dff], [0x20d0, 0x20ff], [0xfe20, 0xfe2f],
];

function inRanges(
  cp: number,
  ranges: readonly (readonly [number, number, ...unknown[]])[]
): number {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [start, end] = ranges[mid];
    if (cp > end) lo = mid + 1;
    else if (cp < start) hi = mid - 1;
    else return mid;
  }
  return -1;
}

export function isCombiningMark(cp: number): boolean {
  return inRanges(cp, MARK_RANGES) >= 0;
}

export function joiningType(cp: number): JoiningType {
  if (cp === 0x200d) return JoiningType.JoinCausing;
  if (
    isCombiningMark(cp) ||
    cp === 0x200b ||
    (cp >= 0x200e && cp <= 0x200f) ||
    (cp >= 0xfe00 && cp <= 0xfe0f)
  )
    return JoiningType.Transparent;
  const i = inRanges(cp, JOINING_RANGES);
  return i >= 0 ? JOINING_RANGES[i][2] : JoiningType.NonJoining;
}

export function isArabicScript(cp: number): boolean {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x0870 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

/** The contextual form of each code point (transparent ones and non-joining letters get Isol/None). */
export function joiningForms(cps: readonly number[]): ArabicForm[] {
  const types = cps.map(joiningType);
  const forms: ArabicForm[] = cps.map(() => ArabicForm.None);
  const joinsNext = (t: JoiningType) =>
    t === JoiningType.DualJoining || t === JoiningType.JoinCausing;
  const joinsPrev = (t: JoiningType) =>
    t === JoiningType.DualJoining ||
    t === JoiningType.RightJoining ||
    t === JoiningType.JoinCausing;
  let prev = -1;
  for (let i = 0; i < cps.length; i++) {
    const t = types[i];
    if (t === JoiningType.Transparent) continue;
    let next = -1;
    for (let k = i + 1; k < cps.length; k++) {
      if (types[k] !== JoiningType.Transparent) {
        next = k;
        break;
      }
    }
    const withPrev = prev >= 0 && joinsPrev(t) && joinsNext(types[prev]);
    const withNext = next >= 0 && joinsNext(t) && joinsPrev(types[next]);
    if (t !== JoiningType.NonJoining && t !== JoiningType.JoinCausing) {
      forms[i] =
        withPrev && withNext
          ? ArabicForm.Medial
          : withPrev
            ? ArabicForm.Final
            : withNext
              ? ArabicForm.Initial
              : ArabicForm.Isolated;
    }
    prev = i;
  }
  return forms;
}

/** Presentation Forms-B: base letter -> [isol, fina, init, medi] (0 when the form does not exist). */
const PRESENTATION = (() => {
  const map = new Map<number, number[]>();
  // prettier-ignore
  const counts: [number, number][] = [
    [0x0621, 1], [0x0622, 2], [0x0623, 2], [0x0624, 2], [0x0625, 2], [0x0626, 4], [0x0627, 2], [0x0628, 4], [0x0629, 2],
    [0x062a, 4], [0x062b, 4], [0x062c, 4], [0x062d, 4], [0x062e, 4], [0x062f, 2], [0x0630, 2], [0x0631, 2], [0x0632, 2],
    [0x0633, 4], [0x0634, 4], [0x0635, 4], [0x0636, 4], [0x0637, 4], [0x0638, 4], [0x0639, 4], [0x063a, 4], [0x0641, 4],
    [0x0642, 4], [0x0643, 4], [0x0644, 4], [0x0645, 4], [0x0646, 4], [0x0647, 4], [0x0648, 2], [0x0649, 2], [0x064a, 4],
  ];
  let code = 0xfe80;
  for (const [base, n] of counts) {
    map.set(base, [code, n > 1 ? code + 1 : 0, n > 2 ? code + 2 : 0, n > 3 ? code + 3 : 0]);
    code += n;
  }
  return map;
})();

/** The presentation form code point of a letter in a form, or 0. */
export function presentationForm(cp: number, form: ArabicForm): number {
  const forms = PRESENTATION.get(cp);
  if (!forms) return 0;
  switch (form) {
    case ArabicForm.Isolated:
      return forms[0];
    case ArabicForm.Final:
      return forms[1];
    case ArabicForm.Initial:
      return forms[2];
    case ArabicForm.Medial:
      return forms[3];
    default:
      return 0;
  }
}