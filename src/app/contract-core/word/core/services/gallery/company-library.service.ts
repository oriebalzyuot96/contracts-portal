import { Injectable } from '@angular/core';
import { SavedPart } from '../../models/gallery.models';

/**
 * The company-wide content library. It needs a server endpoint that does not exist yet, so it
 * reports itself unavailable; wiring the backend means implementing these three members here.
 */
@Injectable()
export class CompanyLibraryService {
  readonly isAvailable: boolean = false;

  list(): Promise<SavedPart[]> {
    return Promise.resolve([]);
  }

  share(part: SavedPart): Promise<void> {
    return Promise.reject(new Error(`The company library cannot take "${part.name}" yet`));
  }
}
