import { CONTRACT_OCR_SLOT_ORDER } from '../constants/ocr-weight-slots.constants';
import { OcrLanguage } from '../enums/ocr-language.enum';
import { readOcrModel } from '../engine/ocr-model-reader';
import { OcrNetwork } from '../engine/ocr-network';
import { OcrSimdKernel } from '../engine/ocr-simd-kernel';
import { OcrEngine } from '../engine/ocr-page-engine';
import { OcrModelSet } from '../models/ocr-model-set.model';
import { OcrRecognizer } from '../models/ocr-recognizer.model';
import { ocrError } from '../constants/ocr-product.constants';
import { assertContractWeightBytes } from '../utils/ocr-weight-bundle.util';
import { OcrModelStore } from './ocr-model-store.service';

/** Builds contract weight graphs from the bundle on first use and keeps them until released. */
export class OcrSession {
  private readonly kernel = OcrSimdKernel.create();
  private detector: OcrNetwork | null = null;
  private readonly recognizers = new Map<string, OcrRecognizer>();

  constructor(private readonly store: OcrModelStore) {}

  async engineFor(language: OcrLanguage): Promise<OcrEngine> {
    this.detector ??= await this.build('detector');
    const models: OcrModelSet = {
      detector: this.detector,
      arabic: language === OcrLanguage.English ? undefined : await this.recognizer('arabic'),
      latin: language === OcrLanguage.Arabic ? undefined : await this.recognizer('latin'),
    };
    return new OcrEngine(models);
  }

  release(): void {
    this.detector = null;
    this.recognizers.clear();
  }

  /** Verifies all three contract weight slots load and compile (detector, arabic, latin). */
  async verifyFullBundle(): Promise<void> {
    for (const id of CONTRACT_OCR_SLOT_ORDER) {
      await this.build(id);
      if (id !== 'detector') {
        await this.store.alphabet(id);
      }
    }
  }

  private async recognizer(id: string): Promise<OcrRecognizer> {
    const known = this.recognizers.get(id);
    if (known) {
      return known;
    }
    const recognizer = { network: await this.build(id), alphabet: await this.store.alphabet(id) };
    this.recognizers.set(id, recognizer);
    return recognizer;
  }

  private async build(id: string): Promise<OcrNetwork> {
    const record = await this.store.record(id);
    const bytes = await this.store.bytes(id);
    assertContractWeightBytes(bytes, record);
    try {
      return new OcrNetwork(readOcrModel(bytes), this.kernel);
    } catch {
      throw new Error(
        ocrError(`weight slot "${id}" (${record.file}) could not be compiled for contract OCR`)
      );
    }
  }
}
