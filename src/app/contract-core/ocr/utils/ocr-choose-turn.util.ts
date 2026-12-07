import { TURN_CHECK_SIDE, TURN_GAIN, TURN_MIN_LINES, TURN_SAMPLE_LINES, WIDE_LINE } from '../constants/ocr-turn.constants';
import { OcrTurn } from '../enums/ocr-turn.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrTurnProbe } from '../models/ocr-turn-probe.model';
import { shrinkImage, turnImage } from './ocr-turn.util';

const wideLines = (boxes: readonly OcrBox[]): number => boxes.filter(box => box.width >= box.height * WIDE_LINE).length;

function meanConfidence(image: OcrImage, boxes: readonly OcrBox[], probe: OcrTurnProbe): number {
  const widest = boxes.slice().sort((a, b) => b.width - a.width).slice(0, TURN_SAMPLE_LINES);
  if (!widest.length) return 0;
  return widest.reduce((sum, box) => sum + probe.confidence(image, box), 0) / widest.length;
}

/**
 * Finds the turn that makes the text upright. First the axis: lines are looked for on a small copy
 * upright and turned a quarter, and the sideways turn wins only if it finds clearly more wide lines.
 * Then the direction: the widest lines are read both ways round and the better reading wins.
 * Cost: two line searches on a small copy and four line readings.
 */
export function chooseTurn(image: OcrImage, probe: OcrTurnProbe): OcrTurn {
  const small = shrinkImage(image, TURN_CHECK_SIDE);
  const upright = probe.lines(small);
  const sideways = probe.lines(turnImage(small, OcrTurn.Quarter));
  if (upright.length + sideways.length < TURN_MIN_LINES) return OcrTurn.None;
  const useSideways = wideLines(sideways) > wideLines(upright) * TURN_GAIN;
  const first = useSideways ? OcrTurn.Quarter : OcrTurn.None;
  const second = useSideways ? OcrTurn.ThreeQuarters : OcrTurn.Half;
  const score = (turn: OcrTurn) => {
    const turned = turnImage(small, turn);
    return meanConfidence(turned, turn === first && useSideways ? sideways : turn === OcrTurn.None ? upright : probe.lines(turned), probe);
  };
  return score(second) > score(first) ? second : first;
}
