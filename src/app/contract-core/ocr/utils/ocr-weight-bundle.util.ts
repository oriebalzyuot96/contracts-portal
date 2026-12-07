import { WEIGHT_BIN_SUFFIX, WEIGHT_FILE_PREFIX, ocrError } from '../constants/ocr-product.constants';
import { CONTRACT_OCR_SLOT_ORDER, contractOcrSlot } from '../constants/ocr-weight-slots.constants';
import type { OcrModelManifest } from '../models/ocr-model-manifest.model';
import type { OcrModelRecord } from '../models/ocr-model-record.model';

export const MIN_CONTRACT_WEIGHT_BYTES = 4096;

export function isContractWeightFilename(file: string): boolean {
  return file.startsWith(WEIGHT_FILE_PREFIX) && file.endsWith(WEIGHT_BIN_SUFFIX);
}

export function assertContractWeightRecord(record: OcrModelRecord): void {
  const slot = contractOcrSlot(record.id);
  if (!slot) {
    throw new Error(ocrError(`unknown weight slot "${record.id}"`));
  }
  if (record.file !== slot.file) {
    throw new Error(
      ocrError(`weight slot "${record.id}" must ship as "${slot.file}" (manifest has "${record.file}")`)
    );
  }
  if (!isContractWeightFilename(record.file)) {
    throw new Error(ocrError(`weight slot "${record.id}" must use a ${WEIGHT_FILE_PREFIX}*.bin file`));
  }
  const minBytes = Math.max(MIN_CONTRACT_WEIGHT_BYTES, slot.minBytes);
  if (!Number.isFinite(record.bytes) || record.bytes < minBytes) {
    throw new Error(
      ocrError(`weight slot "${record.id}" (${slot.role}) is below minimum size (${minBytes} bytes)`)
    );
  }
  if (!/^[a-f0-9]{64}$/.test(record.sha256)) {
    throw new Error(ocrError(`weight slot "${record.id}" has an invalid SHA-256 in manifest.json`));
  }
  if (slot.alphabet) {
    if (record.alphabet !== slot.alphabet) {
      throw new Error(
        ocrError(`weight slot "${record.id}" must list alphabet "${slot.alphabet}" in manifest.json`)
      );
    }
    if (record.alphabetSize != null && record.alphabetSize < slot.minAlphabetSize) {
      throw new Error(ocrError(`weight slot "${record.id}" alphabet is too small for contract OCR`));
    }
  }
}

export function assertContractManifest(manifest: OcrModelManifest): void {
  const ids = new Set(manifest.models.map((m) => m.id));
  for (const slotId of CONTRACT_OCR_SLOT_ORDER) {
    if (!ids.has(slotId)) {
      throw new Error(ocrError(`weight manifest is missing required slot "${slotId}"`));
    }
  }
  for (const model of manifest.models) {
    assertContractWeightRecord(model);
  }
}

export function assertContractWeightBytes(bytes: Uint8Array, record: OcrModelRecord): void {
  assertContractWeightRecord(record);
  if (bytes.length !== record.bytes) {
    throw new Error(
      ocrError(`weight slot "${record.id}" (${record.file}): expected ${record.bytes} bytes, got ${bytes.length}`)
    );
  }
  if (!hasWeightEnvelope(bytes)) {
    throw new Error(ocrError(`weight slot "${record.id}" (${record.file}) is empty or not a weight blob`));
  }
}

export function parseContractAlphabet(bytes: Uint8Array, record: OcrModelRecord): string[] {
  const slot = contractOcrSlot(record.id);
  if (!slot?.alphabet) {
    throw new Error(ocrError(`weight slot "${record.id}" does not use an alphabet file`));
  }
  let characters: unknown;
  try {
    characters = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(ocrError(`alphabet "${slot.alphabet}" is not valid JSON`));
  }
  if (!Array.isArray(characters) || characters.some((c) => typeof c !== 'string')) {
    throw new Error(ocrError(`alphabet "${slot.alphabet}" must be a JSON array of strings`));
  }
  if (characters.length < slot.minAlphabetSize) {
    throw new Error(ocrError(`alphabet "${slot.alphabet}" is too small for contract OCR`));
  }
  if (record.alphabetSize != null && characters.length !== record.alphabetSize) {
    throw new Error(ocrError(`alphabet "${slot.alphabet}" length does not match manifest.json`));
  }
  return characters;
}

function hasWeightEnvelope(bytes: Uint8Array): boolean {
  if (bytes.length < MIN_CONTRACT_WEIGHT_BYTES) {
    return false;
  }
  let nonzero = 0;
  const scan = Math.min(64, bytes.length);
  for (let i = 0; i < scan; i++) {
    if (bytes[i] !== 0) {
      nonzero++;
    }
  }
  return nonzero > 0;
}