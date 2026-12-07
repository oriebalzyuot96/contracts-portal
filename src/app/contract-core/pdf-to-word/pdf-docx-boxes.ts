import type {
  DocxFrame,
  DocxParagraph,
  DocxRun,
  DocxShape,
  DocxSourceLine,
  DocxSourcePage,
  DocxTextBox,
} from './pdf-docx.types';

const MIN_WIDTH = 24;
const MIN_HEIGHT = 10;
const THIN = 2.5;
const MAX_PAGE_SHARE = 0.6;
const SLACK = 2;

/** A drawn box with the lines of text inside it: written as a text box, not as running text. */
export interface TextBoxSource {
  readonly shape: DocxShape;
  readonly lines: DocxSourceLine[];
  /** Each line sits in a box of its own at its place: the lines of a card run side by side, which paragraphs cannot do. */
  readonly perLine?: boolean;
}

/**
 * Room around a line in its own box. Word starts unwrapped text at the box's left edge whatever
 * the paragraph's direction, so the box is as wide as the line: a roomier one moves the line.
 */
const LINE_BOX_PAD = 1;
/**
 * A piece without an Arabic letter (a number, a Latin word) reads left to right even inside a
 * right-to-left line, unless it carries a bracket or a quote: those were read for the line's direction.
 */
const ARABIC_LETTER = /[؀-ۿݐ-ݿ]/;
const PAIRED = /[()[\]{}«»]/;
/** A page with at least this share of its lines on cards is laid out line by line, every line at its place. */
const DESIGNED_SHARE = 0.5;
const LINE_BOX_HEIGHT = 1.3;
/** A holder at most this many line heights tall is a badge. */
const BADGE_HEIGHT = 2.2;

const area = (b: { width: number; height: number }): number => b.width * b.height;

const WHITE = 'ffffff';
const shows = (colour: string | null | undefined): boolean => !!colour && colour.toLowerCase() !== WHITE;

/**
 * A rectangle drawn white on the white page cannot be seen, so the reader takes its text as part
 * of the page's flow; held in a text box at a fixed spot it would sit on top of the text around it.
 */
const visible = (shape: DocxShape): boolean => shows(shape.fill) || shows(shape.stroke);

function holds(shape: DocxShape, line: DocxSourceLine): boolean {
  const middle = line.y + line.height / 2;
  return (
    middle >= shape.y - 1 &&
    middle <= shape.y + shape.height + 1 &&
    line.x >= shape.x - SLACK &&
    line.x + line.width <= shape.x + shape.width + SLACK
  );
}

/** Whether one piece of the line starts outside the picture's side and ends inside it, or the other way. */
function runsAcross(line: DocxSourceLine, picture: { x: number; y: number; width: number; height: number }): boolean {
  const middle = line.y + line.height / 2;
  if (middle <= picture.y || middle >= picture.y + picture.height) return false;
  const right = picture.x + picture.width;
  return piecesOf(line).some(
    piece =>
      (piece.x < picture.x - SLACK && piece.x + piece.width > picture.x + SLACK) ||
      (piece.x < right - SLACK && piece.x + piece.width > right + SLACK)
  );
}

/** Painted rectangles of a page that have text inside, each line given to the smallest box that holds it. */
export function findTextBoxes(
  shapes: readonly DocxShape[],
  lines: readonly DocxSourceLine[],
  page: { width: number; height: number }
): TextBoxSource[] {
  const candidates = shapes.filter(
    shape =>
      !shape.line &&
      visible(shape) &&
      shape.width >= MIN_WIDTH &&
      shape.height >= MIN_HEIGHT &&
      Math.min(shape.width, shape.height) > THIN &&
      area(shape) <= area(page) * MAX_PAGE_SHARE
  );
  const boxes = candidates.map((shape): TextBoxSource => ({ shape, lines: [] }));
  for (const line of lines) {
    const inside = boxes.filter(box => holds(box.shape, line)).sort((a, b) => area(a.shape) - area(b.shape))[0];
    inside?.lines.push(line);
  }
  return boxes.filter(box => box.lines.length > 0).sort((a, b) => a.shape.y - b.shape.y);
}

/**
 * Pictures cut out behind text (a rounded card, a badge) as invisible boxes: the picture draws the
 * card and the box keeps its text on it, where a paragraph flow would let the text drift off. A
 * picture that text runs straight across (a watermark, a faint emblem behind a list) holds nothing.
 */
function pictureHolders(page: DocxSourcePage): DocxShape[] {
  return (page.pictures ?? [])
    .filter(
      picture =>
        picture.behind &&
        picture.width >= MIN_WIDTH &&
        picture.height >= MIN_HEIGHT &&
        area(picture) <= area(page) * MAX_PAGE_SHARE &&
        !page.lines.some(line => runsAcross(line, picture))
    )
    .map(picture => ({
      x: picture.x,
      y: picture.y,
      width: picture.width,
      height: picture.height,
      fill: null,
      stroke: null,
      strokeWidth: 0,
      line: false,
    }));
}

/** The page with its text boxes found, their shapes taken out of the page's shapes. */
export function withTextBoxes(source: DocxSourcePage): DocxSourcePage {
  const holders = pictureHolders(source);
  const page = splitAcrossHolders(source, holders);
  const text = page.lines.filter(line => line.text.trim() && !page.ruledTables?.some(table => table.lines.includes(line)));
  const boxes = findTextBoxes(page.shapes ?? [], text, page);
  const taken = new Set(boxes.flatMap(box => box.lines));
  const held = findHeldBoxes(
    holders,
    text.filter(line => !taken.has(line))
  );
  const besideBadges = badgeNeighbours(held, text.filter(line => !taken.has(line) && !held.some(box => box.lines.includes(line))));
  if (besideBadges.length) {
    const whole = { x: 0, y: 0, width: page.width, height: page.height, fill: null, stroke: null, strokeWidth: 0, line: false };
    held.push({ shape: whole, lines: besideBadges, perLine: true });
  }
  const all = [...boxes, ...held].sort((a, b) => a.shape.y - b.shape.y);
  const pinned = held.reduce((count, box) => count + box.lines.length, 0);
  if (pinned >= text.length * DESIGNED_SHARE) {
    // A page built of cards: its few remaining lines (a section title between cards) would drift as flowing text among boxes that do not move.
    const placed = new Set(all.flatMap(box => box.lines));
    const rest = text.filter(line => !placed.has(line));
    if (rest.length)
      all.push({
        shape: { x: 0, y: 0, width: page.width, height: page.height, fill: null, stroke: null, strokeWidth: 0, line: false },
        lines: rest,
        perLine: true,
      });
  }
  if (!all.length) return source;
  const owned = new Set(boxes.map(box => box.shape));
  return { ...page, shapes: (page.shapes ?? []).filter(shape => !owned.has(shape)), textBoxes: all };
}

/** A holder of one line: a badge or a pill, not a card. */
const isBadge = (box: TextBoxSource): boolean =>
  box.lines.length === 1 && box.shape.height <= Math.max(box.lines[0].height, box.lines[0].size) * BADGE_HEIGHT;

const sharesRow = (line: DocxSourceLine, shape: DocxShape): boolean => {
  const middle = line.y + line.height / 2;
  const shapeMiddle = shape.y + shape.height / 2;
  return (
    (middle > shape.y && middle < shape.y + shape.height) || (shapeMiddle > line.y && shapeMiddle < line.y + line.height)
  );
};

/**
 * Lines on the row of a badge and clear of it: a legend or a list whose items lead with a pinned
 * badge. Flowing, they would centre or wrap away from the badge they explain.
 */
function badgeNeighbours(held: readonly TextBoxSource[], lines: readonly DocxSourceLine[]): DocxSourceLine[] {
  const badges = held.filter(isBadge).map(box => box.shape);
  const picked = lines.filter(line =>
    badges.some(
      shape => sharesRow(line, shape) && (line.x >= shape.x + shape.width || line.x + line.width <= shape.x)
    )
  );
  for (const line of lines) {
    if (picked.includes(line)) continue;
    const above = picked.find(
      p =>
        line.y > p.y &&
        line.y - (p.y + p.height) < p.height * 0.6 &&
        Math.abs((line.dir === 'rtl' ? line.x + line.width - p.x - p.width : line.x - p.x)) < SLACK
    );
    if (above) picked.push(line);
  }
  return picked;
}

/**
 * A line laid over several badges (a row of status pills with their counts) in its differently
 * styled pieces, so each pill can hold its own label.
 */
function splitAcrossHolders(page: DocxSourcePage, holders: readonly DocxShape[]): DocxSourcePage {
  if (!holders.length) return page;
  let split = false;
  const lines = page.lines.flatMap(line => {
    const middle = line.y + line.height / 2;
    const over = holders.filter(
      shape =>
        middle > shape.y &&
        middle < shape.y + shape.height &&
        line.x < shape.x + shape.width &&
        line.x + line.width > shape.x
    );
    if (!over.length || over.some(shape => holds(shape, line))) return [line];
    const pieces = piecesOf(line);
    if (pieces.length > 1) split = true;
    return pieces;
  });
  return split ? { ...page, lines } : page;
}

/** Lines given to the smallest holder that contains them; holders with no line are dropped. */
function findHeldBoxes(holders: readonly DocxShape[], lines: readonly DocxSourceLine[]): TextBoxSource[] {
  const boxes = holders.map((shape): TextBoxSource => ({ shape, lines: [], perLine: true }));
  for (const line of lines) {
    const inside = boxes.filter(box => holds(box.shape, line)).sort((a, b) => area(a.shape) - area(b.shape))[0];
    inside?.lines.push(line);
  }
  return boxes.filter(box => box.lines.length > 0);
}

export type BoxContent = (lines: readonly DocxSourceLine[], frame: DocxFrame) => DocxParagraph[];

/** A paragraph that takes no room, to hold a box that sits above all the text of its page. */
const anchorParagraph = (): DocxParagraph => ({
  text: '',
  size: 1,
  dir: 'ltr',
  bold: false,
  center: false,
  spaceBefore: 0,
  pageBreakBefore: false,
  runs: [],
  lineHeight: 1,
  lineCount: 1,
});

/**
 * The pieces of a line that look different, each as a line of its own at its place. Word sets a
 * line a little wider or narrower than the PDF did, which would move a white digit off the disc it
 * sits on when the digit only leads a longer line.
 */
function piecesOf(line: DocxSourceLine): DocxSourceLine[] {
  const runs = joinedRuns(line.runs?.filter(run => run.text.trim()) ?? []);
  if (runs.length < 2 || runs.some(run => run.left === undefined || run.right === undefined)) return [line];
  return runs.map(run => ({
    ...line,
    bold: run.bold,
    italic: run.italic,
    underline: run.underline,
    color: run.color,
    font: run.font,
    fontClass: run.fontClass,
    text: run.text.trim(),
    dir: ARABIC_LETTER.test(run.text) || PAIRED.test(run.text) ? line.dir : 'ltr',
    x: run.left ?? line.x,
    width: (run.right ?? line.x) - (run.left ?? line.x),
    size: run.size,
    runs: undefined,
  }));
}

const WORD_EDGE = /[\p{L}\p{M}\p{N}]/u;

/** Runs that only change font (a subset for the punctuation, another for the letters) or that meet inside a word. */
const belongTogether = (a: DocxRun, b: DocxRun): boolean =>
  (!!a.bold === !!b.bold && (a.color ?? null) === (b.color ?? null) && Math.abs(a.size - b.size) < 0.5) ||
  (WORD_EDGE.test(a.text.slice(-1)) && WORD_EDGE.test(b.text.charAt(0)));

/**
 * The runs worth a box of their own: a piece set apart by colour, weight or size (a white digit on
 * a disc). Pieces of one word stay whole, or Word would draw the letters unjoined with a gap.
 */
function joinedRuns(runs: readonly DocxRun[]): DocxRun[] {
  const out: DocxRun[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (!last || !belongTogether(last, run)) {
      out.push(run);
      continue;
    }
    const left = Math.min(last.left ?? last.x, run.left ?? run.x);
    const right = Math.max(last.right ?? last.x + last.width, run.right ?? run.x + run.width);
    out[out.length - 1] = { ...last, text: last.text + run.text, width: last.width + run.width, left, right };
  }
  return out;
}

/** One line in an invisible box a little wider than it, flush to the side the line starts from. */
function lineBox(line: DocxSourceLine, content: BoxContent): DocxTextBox {
  const width = line.width + LINE_BOX_PAD * 2;
  const x = line.x - LINE_BOX_PAD;
  const height = Math.max(line.height, line.size) * LINE_BOX_HEIGHT;
  const frame: DocxFrame = { left: x, right: x + width, top: line.y, bottom: line.y + height };
  return {
    x,
    y: line.y,
    width,
    height,
    fill: null,
    stroke: null,
    strokeWidth: 0,
    noWrap: true,
    paragraphs: content([line], frame),
  };
}

/**
 * Anchors each text box to the last paragraph that starts above it, so a reader meets the box's
 * text where it sits among the paragraphs; a box above them all gets a paragraph of its own.
 */
export function attachTextBoxes(
  paragraphs: DocxParagraph[],
  sources: readonly TextBoxSource[],
  content: BoxContent,
  ready: readonly DocxTextBox[] = []
): DocxParagraph[] {
  const out = [...paragraphs];
  const place = (box: DocxTextBox) => {
    let at = -1;
    out.forEach((p, i) => {
      if (p.top !== undefined && p.top < box.y) at = i;
    });
    if (at < 0) {
      out.unshift(anchorParagraph());
      at = 0;
    }
    out[at] = { ...out[at], boxes: [...(out[at].boxes ?? []), box] };
  };
  for (const box of ready) place(box);
  for (const { shape, lines, perLine } of sources) {
    if (perLine) {
      for (const line of lines) for (const piece of piecesOf(line)) place(lineBox(piece, content));
      continue;
    }
    const frame: DocxFrame = { left: shape.x, right: shape.x + shape.width, top: shape.y, bottom: shape.y + shape.height };
    const box: DocxTextBox = {
      x: shape.x,
      y: shape.y,
      width: shape.width,
      height: shape.height,
      fill: shape.fill,
      stroke: shape.stroke,
      strokeWidth: shape.strokeWidth,
      paragraphs: content(lines, frame),
    };
    place(box);
  }
  return out;
}
