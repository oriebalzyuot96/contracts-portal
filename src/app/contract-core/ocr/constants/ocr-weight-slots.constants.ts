/** Canonical Digital Contracts OCR weight slots (detector + recognisers). */

export type ContractOcrSlotId = 'detector' | 'arabic' | 'latin';

export interface ContractOcrWeightSlot {
  readonly id: ContractOcrSlotId;
  readonly file: string;
  readonly alphabet: string | null;
  readonly role: string;
  readonly minBytes: number;
  readonly minAlphabetSize: number;
}

export const CONTRACT_OCR_SLOT_ORDER: readonly ContractOcrSlotId[] = ['detector', 'arabic', 'latin'];

export const CONTRACT_OCR_WEIGHT_SLOTS: Record<ContractOcrSlotId, ContractOcrWeightSlot> = {
  detector: {
    id: 'detector',
    file: 'dc-ocr-detector.bin',
    alphabet: null,
    role: 'contract-page-text-regions',
    minBytes: 1_000_000,
    minAlphabetSize: 0,
  },
  arabic: {
    id: 'arabic',
    file: 'dc-ocr-recognizer-ar.bin',
    alphabet: 'dc-ocr-alphabet-ar.json',
    role: 'contract-arabic-clauses',
    minBytes: 2_000_000,
    minAlphabetSize: 64,
  },
  latin: {
    id: 'latin',
    file: 'dc-ocr-recognizer-en.bin',
    alphabet: 'dc-ocr-alphabet-en.json',
    role: 'contract-latin-english-clauses',
    minBytes: 2_000_000,
    minAlphabetSize: 32,
  },
};

export function contractOcrSlot(id: string): ContractOcrWeightSlot | null {
  return CONTRACT_OCR_WEIGHT_SLOTS[id as ContractOcrSlotId] ?? null;
}