import { DIGITAL_CONTRACTS_OCR, ocrError } from '../constants/ocr-product.constants';
import {
  assertContractManifest,
  assertContractWeightBytes,
  assertContractWeightRecord,
  parseContractAlphabet,
} from '../utils/ocr-weight-bundle.util';
import { OcrByteCache } from '../models/ocr-byte-cache.model';
import { OcrIntegrityError } from '../errors/ocr-integrity.error';
import { OcrModelEnvironment } from '../models/ocr-model-environment.model';
import { OcrModelManifest } from '../models/ocr-model-manifest.model';
import { OcrModelRecord } from '../models/ocr-model-record.model';

/**
 * Digital Contracts weight bundle: bytes must match `manifest.json` (size + SHA-256). Cache Storage
 * copies are re-checked; on failure we reload from the same-origin app bundle only.
 */
export class OcrModelStore {
  private manifest: Promise<OcrModelManifest> | null = null;
  private readonly pending = new Map<string, Promise<Uint8Array>>();

  constructor(
    private readonly base: string,
    private readonly environment: OcrModelEnvironment
  ) {}

  async record(id: string): Promise<OcrModelRecord> {
    const manifest = await this.loadManifest();
    const record = manifest.models.find((model) => model.id === id);
    if (!record) {
      throw new Error(ocrError(`weight slot "${id}" is missing from manifest.json`));
    }
    assertContractWeightRecord(record);
    return record;
  }

  bytes(id: string): Promise<Uint8Array> {
    let job = this.pending.get(id);
    if (!job) {
      job = this.load(id).finally(() => this.pending.delete(id));
      this.pending.set(id, job);
    }
    return job;
  }

  async alphabet(id: string): Promise<string[]> {
    const record = await this.record(id);
    if (!record.alphabet) {
      throw new Error(ocrError(`weight slot "${id}" has no alphabet file`));
    }
    const bytes = await this.environment.fetchBytes(`${this.base}/${record.alphabet}`);
    const characters = parseContractAlphabet(bytes, record);
    return [...characters, ' '];
  }

  private loadManifest(): Promise<OcrModelManifest> {
    this.manifest ??= this.environment
      .fetchBytes(`${this.base}/manifest.json`)
      .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as OcrModelManifest)
      .then((manifest) => {
        if (manifest.product && manifest.product !== DIGITAL_CONTRACTS_OCR) {
          throw new Error(ocrError('weight manifest is not for this product'));
        }
        assertContractManifest(manifest);
        return manifest;
      });
    return this.manifest;
  }

  private async load(id: string): Promise<Uint8Array> {
    const record = await this.record(id);
    const cache = this.environment.cache;
    const cached = cache ? await this.readCached(cache, record) : null;
    if (cached) {
      return cached;
    }
    const bytes = await this.environment.fetchBytes(`${this.base}/${record.file}`);
    assertContractWeightBytes(bytes, record);
    if (!(await this.matches(bytes, record))) {
      throw new OcrIntegrityError(id);
    }
    await cache?.put(record.file, bytes).catch(() => undefined);
    return bytes;
  }

  private async readCached(cache: OcrByteCache, record: OcrModelRecord): Promise<Uint8Array | null> {
    const stored = await cache.get(record.file).catch(() => null);
    if (stored) {
      try {
        assertContractWeightBytes(stored, record);
        if (await this.matches(stored, record)) {
          return stored;
        }
      } catch {
        /* damaged cache entry */
      }
    }
    if (stored) {
      await cache.remove(record.file).catch(() => undefined);
    }
    return null;
  }

  private async matches(bytes: Uint8Array, record: OcrModelRecord): Promise<boolean> {
    return bytes.length === record.bytes && (await this.environment.digest(bytes)) === record.sha256;
  }
}
