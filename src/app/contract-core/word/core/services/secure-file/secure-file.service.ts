import { Injectable, signal } from '@angular/core';
import { isCompoundFile } from '../../../engine/cfb/signature';
import { DocxError, DocxErrorReason } from '../../../engine/errors';
import { PasswordAsk } from '../../enums/password-ask.enum';
import { PasswordRequest, UnlockedFile } from '../../models/secure-file.models';

const loadCrypto = () => import('../../../engine/crypto/office-crypto');

/**
 * Password-encrypted documents: asks for the password, decrypts with WebCrypto, and on save
 * offers to keep the password (the file is encrypted again) or remove it. The cryptography is
 * loaded only when such a file appears. The password stays in memory for the open document only.
 */
@Injectable()
export class SecureFileService {
  readonly request = signal<PasswordRequest | null>(null);
  /** The password of the open document; null when it was not encrypted or the password was removed. */
  private password: string | null = null;
  private answer: ((value: string | boolean | null) => void) | null = null;

  get encrypted(): boolean {
    return this.password !== null;
  }

  /**
   * The package inside a file: as is (a zip package or a Word 97-2003 compound file), or
   * decrypted once the person gives the right password.
   */
  async unlock(data: Uint8Array, fileName: string): Promise<UnlockedFile | null> {
    if (!isCompoundFile(data)) return { data, password: null };
    const crypto = await loadCrypto();
    const file = crypto.readEncrypted(data);
    if (!file) return { data, password: null };
    this.request.set({ ask: PasswordAsk.Open, fileName, wrong: false, busy: false });
    try {
      for (;;) {
        const password = await this.wait();
        if (typeof password !== 'string') return null;
        this.request.update((r) => r && { ...r, busy: true });
        try {
          return { data: await crypto.decryptFile(file, password), password };
        } catch (err) {
          if (!(err instanceof DocxError) || err.reason !== DocxErrorReason.WrongPassword) throw err;
          this.request.update((r) => r && { ...r, wrong: true, busy: false });
        }
      }
    } finally {
      this.request.set(null);
    }
  }

  /** Remembers the password of the document that just opened. */
  opened(password: string | null): void {
    this.password = password;
  }

  /** Asks whether this save keeps the password; null when the person closes the question. */
  async askKeep(fileName: string): Promise<boolean | null> {
    this.request.set({ ask: PasswordAsk.Save, fileName, wrong: false, busy: false });
    try {
      const keep = await this.wait();
      if (keep === false) this.password = null;
      return typeof keep === 'boolean' ? keep : null;
    } finally {
      this.request.set(null);
    }
  }

  /** The saved package, encrypted again with the document's password while it has one. */
  async seal(blob: Blob): Promise<Blob> {
    if (this.password === null) return blob;
    const { encryptPackage } = await loadCrypto();
    const out = await encryptPackage(new Uint8Array(await blob.arrayBuffer()), this.password);
    return new Blob([out as BlobPart], { type: 'application/octet-stream' });
  }

  /** The dialog's answer: a password, keep (true) or remove (false), or null when closed. */
  respond(value: string | boolean | null): void {
    const answer = this.answer;
    this.answer = null;
    answer?.(value);
  }

  private wait(): Promise<string | boolean | null> {
    return new Promise((resolve) => (this.answer = resolve));
  }
}
