import type { PageFill } from './page-fill';

/** What a whole-document replace takes from the incoming document besides its body. */
export interface ReplacedPageSettings {
  finalSectPr: Element | null;
  pageColor: string | null;
  /** Any picture it names must already be in the open document's package. */
  pageFill: PageFill | null;
  mirrorMargins: boolean;
  gutterAtTop: boolean;
}
