import { OcrDirection } from '../enums/ocr-direction.enum';
import { OcrLanguage } from '../enums/ocr-language.enum';
import { textRegions } from '../utils/ocr-text-regions.util';
import { regionToTensor, rotateImage, toGray, unrotatePoint } from '../utils/ocr-raster.util';
import { TURN_CHECK_SIDE } from '../constants/ocr-turn.constants';
import { OcrTurn } from '../enums/ocr-turn.enum';
import type { OcrTurnProbe } from '../models/ocr-turn-probe.model';
import { chooseTurn } from '../utils/ocr-choose-turn.util';
import { findPageQuad } from '../utils/ocr-page-quad.util';
import { warpQuad } from '../utils/ocr-warp.util';
import { turnImage } from '../utils/ocr-turn.util';
import { flattenIllumination } from '../utils/ocr-illumination.util';
import { invertIfDark } from '../utils/ocr-invert-dark.util';
import { normalizeLine } from '../utils/ocr-line-normalize.util';
import { columnOrder } from '../utils/ocr-columns.util';
import { hasArabicLetters, isLatinWord, mergeMixedLine, needsLatinRescue } from '../utils/ocr-mixed-line.util';
import { estimateSkew } from '../utils/ocr-skew.util';
import { OcrBox } from '../models/ocr-box.model';
import { OcrCancelledError } from '../errors/ocr-cancelled.error';
import { OcrImage } from '../models/ocr-image.model';
import { OcrLine } from '../models/ocr-line.model';
import { OcrOptions } from '../models/ocr-options.model';
import { OcrPageResult } from '../models/ocr-page-result.model';
import { decodeCtc } from '../utils/ocr-ctc.util';
import { buildLine } from '../utils/ocr-line-words.util';
import { markIbans } from '../utils/ocr-iban-mark.util';
import { betterReading } from '../utils/ocr-reading-choice.util';
import { mergeChunkLines } from '../utils/ocr-merge-chunks.util';
import { splitLongBox } from '../utils/ocr-line-split.util';
import { withoutArabicMarks } from '../utils/ocr-arabic-marks.util';
import { lineBand } from '../utils/ocr-line-band.util';
import { inReadingOrder } from '../utils/ocr-reading-order.util';
import { withoutStrayMarks } from '../utils/ocr-stray-marks.util';
import { lightOnDark } from '../utils/ocr-light-on-dark.util';
import { fitToInk } from '../utils/ocr-ink-extent.util';
import { knownArabicWord, repairArabicLine } from '../utils/ocr-arabic-lexicon.util';
import { applyWordRescue } from '../utils/ocr-word-rescue.util';
import { richerDigitLine } from '../utils/ocr-digit-reading.util';
import { uncoveredInk } from '../utils/ocr-gap-ink.util';
import { spliceClearerCode } from '../utils/ocr-code-span.util';
import { repairCodeGlyphs } from '../utils/ocr-code-glyphs.util';
import { repairEasternDigits } from '../utils/ocr-eastern-digit-shape.util';
import { markCodeLines } from '../utils/ocr-code-lines.util';
import { arabicAnswerBadge, fixNumberSeparators, joinBadgeLetters } from '../utils/ocr-text-rules.util';
import { badgeBoxBeside, badgeGlyph, badgeLetter, leadWithRightBadge } from '../utils/ocr-badge-beside.util';
import { wordSegments } from '../utils/ocr-word-segments.util';
import { SEGMENT_MIN_CONFIDENCE } from '../constants/ocr-word-segments.constants';
import { betterUnmarkedReading, lineAt } from '../utils/ocr-unmarked-reading.util';
import { MARKS_MIN_FOUND } from '../constants/ocr-arabic-marks.constants';
import type { OcrRecognizer } from '../models/ocr-recognizer.model';
import type { OcrModelSet } from '../models/ocr-model-set.model';
import type { OcrRunControl } from '../models/ocr-run-control.model';
import { DETECTION_NORMALIZATION, RECOGNITION_NORMALIZATION, DEFAULT_DETECTION_SIDE, LINE_HEIGHT, MIN_LINE_WIDTH, MAX_LINE_WIDTH, SKEW_TOLERANCE, WEAK_LINE, MIN_TEXT_PX, AUTO_SAMPLE_LINES, OCR_REC_BATCH, OCR_YIELD_EVERY } from '../constants/ocr-engine.constants';
import { sliceRecOutput, stackRecTensors } from '../utils/ocr-rec-batch.util';

function roundUp(value: number, multiple: number): number {
  return Math.ceil(value / multiple) * multiple;
}

/**
 * Finds text lines on a page image and reads them. One detector run for the page, then recogniser
 * runs. Crops that share a width are packed (up to OCR_REC_BATCH); a graph that cannot take a batch
 * falls back to one crop per run.
 */
export class OcrEngine {
  private recBatchOff = false;

  constructor(private readonly models: OcrModelSet) {}

  async recognizePage(image: OcrImage, options: OcrOptions, control: OcrRunControl): Promise<OcrPageResult> {
    const started = performance.now();
    const prepared = this.prepare(image, options);
    const turn = options.autoTurn ? chooseTurn(prepared, this.turnProbe(options)) : OcrTurn.None;
    const turned = turnImage(prepared, turn);
    const { leveled, skew } = this.level(turned, options);
    const boxes = await this.findLines(leveled, options, control);
    const language = this.resolveLanguage(leveled, boxes, options);
    const ordered = columnOrder(
      boxes.map((box) => ({ box })),
      language !== OcrLanguage.English,
      leveled.width
    ).map((item) => item.box);

    const lines: OcrLine[] = [];
    for (let index = 0; index < ordered.length; index++) {
      this.throwIfCancelled(control);
      control.progress?.(index, ordered.length);
      const line = this.readLine(leveled, ordered[index], language, options.fast === true);
      if (line) {
        const shaped = repairEasternDigits(leveled, skew === 0 ? repairCodeGlyphs(leveled, line) : line);
        const repaired = repairArabicLine(shaped);
        lines.push(this.toPageSpace(normalizeLine(markIbans(fixNumberSeparators(leadWithRightBadge(inReadingOrder(withoutStrayMarks(repaired))))), options), turned, skew));
      }
      if (index % OCR_YIELD_EVERY === OCR_YIELD_EVERY - 1) await control.yieldToHost?.();
    }
    control.progress?.(ordered.length, ordered.length);

    const rightToLeft = lines.filter((line) => line.direction === OcrDirection.RightToLeft).length;
    const arabicPage = rightToLeft * 2 > lines.length;
    const withLetters = arabicPage ? joinBadgeLetters(lines) : lines;
    const finished = withLetters.map(line => (line.badge ? arabicAnswerBadge(line) : line));
    return {
      width: turned.width,
      height: turned.height,
      skewDegrees: skew,
      turnDegrees: turn,
      image: options.returnImage ? turned : undefined,
      direction: arabicPage ? OcrDirection.RightToLeft : OcrDirection.LeftToRight,
      lines: markCodeLines(columnOrder(finished, arabicPage, turned.width)),
      elapsedMs: Math.round(performance.now() - started),
    };
  }

  /** Evens out the light of a photo and, when asked, flattens the page found in it. */
  private prepare(image: OcrImage, options: OcrOptions): OcrImage {
    const upright = invertIfDark(image);
    const inverted = upright !== image;
    const even = options.photo || inverted ? flattenIllumination(upright) : upright;
    const quad = options.straighten ? findPageQuad(even) : null;
    return quad ? warpQuad(even, quad) : even;
  }

  private level(image: OcrImage, options: OcrOptions): { leveled: OcrImage; skew: number } {
    if (options.deskew === false) {
      return { leveled: image, skew: 0 };
    }
    const skew = estimateSkew(toGray(image));
    return Math.abs(skew) < SKEW_TOLERANCE ? { leveled: image, skew: 0 } : { leveled: rotateImage(image, -skew), skew };
  }

  /** The questions the orientation check asks: where lines are on a small copy, and how well one reads. */
  private turnProbe(options: OcrOptions): OcrTurnProbe {
    const reader = options.language === OcrLanguage.English ? (this.models.latin ?? this.models.arabic) : this.models.arabic;
    return {
      lines: image => this.detectBoxes(image, TURN_CHECK_SIDE),
      confidence: (image, box) => (reader ? (this.recognize(image, box, reader)?.confidence ?? 0) : 0),
    };
  }

  private async findLines(image: OcrImage, options: OcrOptions, control: OcrRunControl): Promise<OcrBox[]> {
    this.throwIfCancelled(control);
    await control.yieldToHost?.();
    return this.detectBoxes(image, options.detectionSide ?? DEFAULT_DETECTION_SIDE);
  }

  private detectBoxes(image: OcrImage, side: number): OcrBox[] {
    const longSide = Math.max(image.width, image.height);
    const target = Math.min(side, longSide);
    const scale = target / longSide;
    const width = Math.max(32, roundUp(image.width * scale, 32));
    const height = Math.max(32, roundUp(image.height * scale, 32));
    const input = regionToTensor(image, { x: 0, y: 0, width: image.width, height: image.height }, width, height, DETECTION_NORMALIZATION);
    const map = this.models.detector.run(input);
    const found = textRegions(map.data, width, height);
    const sx = image.width / width;
    const sy = image.height / height;
    return found
      .map((box) => ({ x: box.x * sx, y: box.y * sy, width: box.width * sx, height: box.height * sy }))
      .filter((box) => box.height >= MIN_TEXT_PX);
  }

  /** `Auto` reads the three widest lines with the Arabic reader: any right-to-left line means Arabic and English. */
  private resolveLanguage(image: OcrImage, boxes: readonly OcrBox[], options: OcrOptions): OcrLanguage {
    if (options.language !== OcrLanguage.Auto) return options.language;
    const { arabic, latin } = this.models;
    if (!arabic) return OcrLanguage.English;
    if (!latin) return OcrLanguage.Arabic;
    const widest = boxes.slice().sort((a, b) => b.width - a.width).slice(0, AUTO_SAMPLE_LINES);
    const found = widest.some(box => this.recognize(image, box, arabic)?.direction === OcrDirection.RightToLeft);
    return found ? OcrLanguage.Both : OcrLanguage.English;
  }

  /** Reads a line; light text on a dark ground is read from a copy with its colours turned over. */
  private readLine(image: OcrImage, found: OcrBox, language: OcrLanguage, fast: boolean): OcrLine | null {
    const turned = lightOnDark(image, found);
    if (!turned) {
      const plain = this.readDarkText(image, found, language, fast);
      return plain && this.withBadgeLetter(image, fitToInk(plain, image), language);
    }
    const line = this.readDarkText(turned.image, turned.box, language, fast);
    return line && { ...lineAt(fitToInk(line, turned.image), turned.x, turned.y, found), badge: true };
  }

  /** A light letter on a dark pill to the right of the answer, missed because the detector follows dark ink. */
  private withBadgeLetter(image: OcrImage, line: OcrLine, language: OcrLanguage): OcrLine {
    if (language === OcrLanguage.English || badgeLetter(line.text.split(/\s+/)[0] ?? '')) return line;
    const strip = badgeBoxBeside(image, line.box);
    if (!strip) return line;
    const drawn = badgeGlyph(image, strip);
    if (drawn) {
      const word = { text: drawn, box: strip, confidence: 0.5, direction: line.direction };
      return { ...line, text: `${drawn} ${line.text}`.trim(), words: [word, ...line.words] };
    }
    const turned = lightOnDark(image, strip);
    if (!turned) return line;
    const letter = this.readDarkText(turned.image, turned.box, OcrLanguage.Arabic, true);
    const token = letter ? badgeLetter(letter.text) : null;
    if (!token || !letter) return line;
    return { ...line, text: `${token} ${line.text}`.trim(), words: [...letter.words, ...line.words] };
  }

  private readDarkText(image: OcrImage, found: OcrBox, language: OcrLanguage, fast: boolean): OcrLine | null {
    const box = lineBand(image, found);
    const options = { language };
    const primary = language === OcrLanguage.English ? (this.models.latin ?? this.models.arabic) : this.models.arabic;
    if (!primary) {
      throw new Error(
        'Digital Contracts OCR: no text recogniser for the selected language on this contract page'
      );
    }
    let original = this.recognize(image, box, primary);
    if (primary === this.models.arabic) original = this.withoutMarksIfClearer(image, box, primary, original);
    if (fast) return original;
    const finish = (value: OcrLine | null, latinLine?: OcrLine | null): OcrLine | null => {
      if (!value || primary !== this.models.arabic) return value;
      const rescued = this.rescueBrokenWords(image, box, primary, value) ?? value;
      const withDigits = this.preferDigitWindows(image, box, primary, rescued) ?? rescued;
      const withGaps = this.readUncoveredInk(image, primary, withDigits) ?? withDigits;
      return latinLine ? spliceClearerCode(withGaps, latinLine) : withGaps;
    };
    let line = original;
    const second = this.models.latin;
    if (
      second &&
      second !== primary &&
      options.language === OcrLanguage.Both &&
      line &&
      line.direction === OcrDirection.LeftToRight &&
      line.confidence < WEAK_LINE
    ) {
      const latinLine = this.recognize(image, box, second);
      const digitLine = /[\d\u0660-\u0669\u06f0-\u06f9]/.test(line.text);
      const lettersOnly = !!latinLine && /^[A-Za-z]+$/.test(latinLine.text.trim());
      if (!(digitLine && lettersOnly)) line = betterReading(line, latinLine);
    }
    const both = !!second && second !== primary && options.language === OcrLanguage.Both && !!line;
    if (both && second && line && needsLatinRescue(line)) {
      const latinLine = this.recognize(image, box, second);
      if (line.direction === OcrDirection.RightToLeft) {
        const segmented = mergeMixedLine(line, this.readWords(image, box, second), isLatinWord);
        return finish(mergeMixedLine(segmented, latinLine, isLatinWord), latinLine);
      }
      return finish(mergeMixedLine(line, latinLine, isLatinWord), latinLine);
    }
    if (both && line && original && line !== original && needsLatinRescue(line)) {
      return finish(mergeMixedLine(line, original, hasArabicLetters));
    }
    return finish(line);
  }

  /**
   * A short token that is not a word is read again on its own ink, with the diacritics painted out.
   * The alone reading replaces it only when that reading is one dictionary word that still contains
   * the letters the line kept.
   */
  private rescueBrokenWords(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer, line: OcrLine | null): OcrLine | null {
    if (!line || line.direction !== OcrDirection.RightToLeft) return line;
    if (!line.words.some(word => /[\u0600-\u06ff]/.test(word.text) && !knownArabicWord(word.text))) return line;
    const unmarked = withoutArabicMarks(image, box);
    const source = unmarked && unmarked.found > 0 ? unmarked : null;
    const picture = source?.image ?? image;
    const crop = source?.box ?? box;
    const dx = source?.x ?? 0;
    const dy = source?.y ?? 0;
    const place = (picture: OcrImage, crop: OcrBox, ox: number, oy: number) => {
      const segments = wordSegments(picture, crop);
      if (segments.length < 2) return [];
      return this.recognizeBoxes(picture, segments, recognizer).flatMap((reading, index) => {
        if (!reading) return [];
        const segment = segments[index];
        return [{ text: reading.text, confidence: reading.confidence, box: { ...segment, x: segment.x + ox, y: segment.y + oy } }];
      });
    };
    const unmarkedRescue = applyWordRescue(line, place(picture, crop, dx, dy));
    if (unmarkedRescue !== line || !source) return unmarkedRescue;
    return applyWordRescue(line, place(image, box, 0, 0));
  }

  /**
   * Ink the line reader left uncovered, on a line that already has eastern digits, is read on its
   * own. A run of those digits, or one Arabic letter, is added where it sits.
   */
  private readUncoveredInk(image: OcrImage, recognizer: OcrRecognizer, line: OcrLine | null): OcrLine | null {
    if (!line || line.direction !== OcrDirection.RightToLeft || !/[\u0660-\u0669]/.test(line.text)) return line;
    const gaps = uncoveredInk(image, line);
    if (!gaps.length) return line;
    const extra = this.recognizeBoxes(image, gaps, recognizer).flatMap((reading, index) => {
      if (!reading || reading.confidence < 0.45) return [];
      const text = reading.text.trim();
      const digitsOnly = text.replace(/[^\u0660-\u0669]/g, '');
      const digits = digitsOnly.length > 0 && digitsOnly.length <= 8 && digitsOnly.length >= text.replace(/\s/g, '').length - 2;
      const letter = /^[\u0621-\u064A]$/.test(text) && reading.confidence >= 0.7;
      if (!digits && !letter) return [];
      return [{ text: digits ? digitsOnly : text, box: gaps[index], confidence: reading.confidence, direction: line.direction }];
    });
    if (!extra.length) return line;
    return inReadingOrder({ ...line, words: [...line.words, ...extra] });
  }

  /**
   * A wide Arabic line that came back with few digits is read again in two pieces and in three.
   * The reading that restores the most digits, without losing the letters, is kept.
   */
  private preferDigitWindows(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer, line: OcrLine | null): OcrLine | null {
    if (!line || line.direction !== OcrDirection.RightToLeft || box.width < box.height * 8) return line;
    const have = (line.text.match(/[\d\u0660-\u0669\u06f0-\u06f9]/g) ?? []).length;
    const glued = line.words.some(word => /[\u0660-\u0669]/.test(word.text) && /[\u0621-\u064A]/.test(word.text));
    if (!/[\u0621-\u064A]/.test(line.text) || ((have < 1 || have >= 10) && !glued)) return line;
    let best = line;
    for (const parts of [2, 3, 4]) {
      const width = box.width / parts;
      const merged = mergeChunkLines(
        Array.from({ length: parts }, (_, index) => ({
          line: this.recognizePiece(image, { x: box.x + index * width, y: box.y, width, height: box.height }, recognizer),
          spaceBefore: index > 0,
        }))
      );
      best = richerDigitLine(best, merged);
    }
    return best;
  }

  /**
   * Reads a line word by word with one recogniser: the words of a mixed line that the whole-line
   * readings skipped or garbled are often read cleanly alone. Only confident words are kept; null
   * when the line is not cut into words.
   */
  private readWords(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer): OcrLine | null {
    const segments = wordSegments(image, box);
    const words = this.recognizeBoxes(image, segments, recognizer)
      .flatMap(reading => (reading && reading.confidence >= SEGMENT_MIN_CONFIDENCE ? reading.words : []));
    if (!words.length) return null;
    return { text: words.map(word => word.text).join(' '), box, confidence: Math.min(...words.map(word => word.confidence)), direction: OcrDirection.LeftToRight, words };
  }

  /**
   * Diacritics make the reader drop letters even when it is sure of what it kept. A right-to-left
   * line is read again with those marks taken out of the picture, and the clearer reading is kept.
   * A line with no marks stays on the first read.
   */
  private withoutMarksIfClearer(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer, line: OcrLine | null): OcrLine | null {
    if (!line || line.direction !== OcrDirection.RightToLeft) return line;
    const unmarked = withoutArabicMarks(image, box);
    if (!unmarked || unmarked.found < MARKS_MIN_FOUND) return line;
    const reading = this.recognize(unmarked.image, unmarked.box, recognizer);
    return betterUnmarkedReading(line, reading && lineAt(reading, unmarked.x, unmarked.y, box));
  }

  /**
   * A wide Arabic line that already shows a few digits is read again in two halves. The halves win
   * only when they keep the letters and recover more digits than the single read dropped.
   */
  private preferHalves(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer, line: OcrLine | null): OcrLine | null {
    if (!line || line.direction !== OcrDirection.RightToLeft || box.width < box.height * 8) return line;
    if (!/[\u0621-\u064A]/.test(line.text) || !/[\d\u0660-\u0669\u06f0-\u06f9]/.test(line.text)) return line;
    const mid = box.x + box.width / 2;
    const halves = mergeChunkLines([
      { line: this.recognizePiece(image, { ...box, width: box.width / 2 }, recognizer), spaceBefore: false },
      { line: this.recognizePiece(image, { x: mid, y: box.y, width: box.width / 2, height: box.height }, recognizer), spaceBefore: true },
    ]);
    if (!halves) return line;
    const digitRun = (text: string): string => (text.match(/[\d\u0660-\u0669\u06f0-\u06f9]/g) ?? []).join('');
    const letters = (text: string): number => text.match(/[\u0621-\u064A]/g)?.length ?? 0;
    const kept = digitRun(line.text);
    const gained = digitRun(halves.text);
    const recovered = gained.length > kept.length && (kept.length === 0 || gained.includes(kept));
    return recovered && letters(halves.text) + 3 >= letters(line.text) ? halves : line;
  }

  /** Reads a line; a very long one is read in pieces cut at spaces, because the reader loses the tail of long words. */
  private recognize(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer): OcrLine | null {
    const pieces = splitLongBox(image, box);
    if (pieces.length === 1) return this.preferHalves(image, box, recognizer, this.recognizePiece(image, box, recognizer));
    const lines = this.recognizeBoxes(image, pieces.map(piece => piece.box), recognizer);
    return mergeChunkLines(pieces.map((piece, index) => ({ line: lines[index], spaceBefore: piece.spaceBefore, gapRatio: piece.gapRatio })));
  }

  /** Same-width crops in one forward pass; otherwise one run each. */
  private recognizeBoxes(image: OcrImage, boxes: readonly OcrBox[], recognizer: OcrRecognizer): (OcrLine | null)[] {
    if (!boxes.length) return [];
    if (boxes.length === 1 || this.recBatchOff) return boxes.map(box => this.recognizePiece(image, box, recognizer));
    const widthOf = (box: OcrBox) =>
      Math.min(MAX_LINE_WIDTH, Math.max(MIN_LINE_WIDTH, Math.ceil((LINE_HEIGHT * box.width) / box.height)));
    const out: (OcrLine | null)[] = new Array(boxes.length);
    for (let start = 0; start < boxes.length; ) {
      const width = widthOf(boxes[start]);
      let end = start + 1;
      while (end < boxes.length && end - start < OCR_REC_BATCH && widthOf(boxes[end]) === width) end++;
      const slice = boxes.slice(start, end);
      if (slice.length === 1 || this.recBatchOff) {
        slice.forEach((box, offset) => {
          out[start + offset] = this.recognizePiece(image, box, recognizer);
        });
      } else {
        const packed = this.recognizePacked(image, slice, width, recognizer);
        if (!packed) {
          slice.forEach((box, offset) => {
            out[start + offset] = this.recognizePiece(image, box, recognizer);
          });
        } else {
          packed.forEach((line, offset) => {
            out[start + offset] = line;
          });
        }
      }
      start = end;
    }
    return out;
  }

  private recognizePacked(
    image: OcrImage,
    boxes: readonly OcrBox[],
    width: number,
    recognizer: OcrRecognizer
  ): (OcrLine | null)[] | null {
    try {
      const stacked = stackRecTensors(
        boxes.map(box => regionToTensor(image, box, width, LINE_HEIGHT, RECOGNITION_NORMALIZATION))
      );
      const output = recognizer.network.run(stacked);
      if (output.dims[0] !== boxes.length) {
        this.recBatchOff = true;
        return null;
      }
      return boxes.map((box, index) => {
        const slice = sliceRecOutput(output, index);
        return slice ? buildLine(decodeCtc(slice, recognizer.alphabet), box) : null;
      });
    } catch {
      this.recBatchOff = true;
      return null;
    }
  }

  private recognizePiece(image: OcrImage, box: OcrBox, recognizer: OcrRecognizer): OcrLine | null {
    const width = Math.min(MAX_LINE_WIDTH, Math.max(MIN_LINE_WIDTH, Math.ceil((LINE_HEIGHT * box.width) / box.height)));
    const input = regionToTensor(image, box, width, LINE_HEIGHT, RECOGNITION_NORMALIZATION);
    const decoded = decodeCtc(recognizer.network.run(input), recognizer.alphabet);
    return buildLine(decoded, box);
  }

  private toPageSpace(line: OcrLine, original: OcrImage, skew: number): OcrLine {
    if (skew === 0) {
      return line;
    }
    const move = (box: OcrBox): OcrBox => {
      const [cx, cy] = unrotatePoint(box.x + box.width / 2, box.y + box.height / 2, original.width, original.height, -skew);
      return { x: cx - box.width / 2, y: cy - box.height / 2, width: box.width, height: box.height };
    };
    return { ...line, box: move(line.box), words: line.words.map((word) => ({ ...word, box: move(word.box) })) };
  }

  private throwIfCancelled(control: OcrRunControl): void {
    if (control.isCancelled()) {
      throw new OcrCancelledError();
    }
  }
}
