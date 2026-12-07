import { Injectable, signal } from '@angular/core';

/** A field's box as the signer left it, in the field's own units (page points, top-left origin). */
export interface SignerFieldGeometry {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the signer moved or resized fields during this visit, keyed by field id, so the approve
 * request can carry it. `null` means the signer put the field back where the sender placed it; a
 * field with no entry was not touched during this visit.
 */
@Injectable({ providedIn: 'root' })
export class PdfSignerGeometryService {
  private readonly arranged = new Map<string, SignerFieldGeometry | null>();

  /**
   * How many times their base size the signing page's Field size control draws the fields their
   * sender allows resizing, on every page; 1 is the size they were placed or left at.
   */
  readonly scale = signal(1);
  /** Changes on every move, resize or reset, so views drawn from the boxes can follow them. */
  readonly version = signal(0);

  set(id: string, geometry: SignerFieldGeometry | null): void {
    this.arranged.set(id, geometry ? { ...geometry } : null);
    this.version.update(value => value + 1);
  }

  has(id: string): boolean {
    return this.arranged.has(id);
  }

  get(id: string): SignerFieldGeometry | null | undefined {
    const geometry = this.arranged.get(id);
    return geometry ? { ...geometry } : geometry;
  }

  clear(): void {
    this.arranged.clear();
    this.version.update(value => value + 1);
  }
}
