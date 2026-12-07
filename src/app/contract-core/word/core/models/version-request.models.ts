import { Version } from './version.models';

/** A request to load a saved version into the editor: read-only, or restored for editing. */
export interface VersionOpenRequest {
  version: Version;
  restore: boolean;
}
