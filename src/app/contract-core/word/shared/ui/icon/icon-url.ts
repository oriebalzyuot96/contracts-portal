import { IconNameRef } from './icon-name.enum';

/** Where the editor's icon files are served; one SVG file per icon name, in kebab case. */
const ICON_DIR = '/assets/images/icons/word-contract-editor/';

export function iconUrl(name: IconNameRef): string {
  return ICON_DIR + name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) + '.svg';
}
