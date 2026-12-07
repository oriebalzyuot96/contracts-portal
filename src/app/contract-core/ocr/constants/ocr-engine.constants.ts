import type { OcrNormalization } from '../models/ocr-normalization.model';

export const DETECTION_NORMALIZATION: OcrNormalization = {
  mean: [0.485, 0.456, 0.406],
  deviation: [0.229, 0.224, 0.225],
  blueFirst: true,
};

export const RECOGNITION_NORMALIZATION: OcrNormalization = {
  mean: [0.5, 0.5, 0.5],
  deviation: [0.5, 0.5, 0.5],
  blueFirst: true,
};

export const DEFAULT_DETECTION_SIDE = 960;

export const LINE_HEIGHT = 48;

export const MIN_LINE_WIDTH = 16;

export const MAX_LINE_WIDTH = 3200;

export const SKEW_TOLERANCE = 0.3;

export const WEAK_LINE = 0.8;

export const MIN_TEXT_PX = 6;

/** How many of the widest lines are read first to decide the language when it is set to automatic. */
export const AUTO_SAMPLE_LINES = 3;

/** Recogniser forward passes packed when every crop shares one width. */
export const OCR_REC_BATCH = 8;

/** Host turns between line reads so cancel still lands without a turn per line. */
export const OCR_YIELD_EVERY = 8;
