import { esc } from './common';

export const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const REL_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  `xmlns:r="${REL_BASE}" ` +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
export const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';

/** The relationships of one part. */
export class Rels {
  private readonly list: string[] = [];

  constructor(readonly part: string) {}

  add(type: string, target: string, external = false): string {
    const id = `rId${this.list.length + 1}`;
    this.list.push(
      `<Relationship Id="${id}" Type="${REL_BASE}/${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ''}/>`
    );
    return id;
  }

  get empty(): boolean {
    return !this.list.length;
  }

  xml(): string {
    return `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.list.join('')}</Relationships>`;
  }

  /** word/document.xml -> word/_rels/document.xml.rels */
  get path(): string {
    const i = this.part.lastIndexOf('/');
    return `${this.part.slice(0, i + 1)}_rels/${this.part.slice(i + 1)}.rels`;
  }
}

/** The files of the .docx being built, with their content types. */
export class Output {
  readonly files = new Map<string, string | Uint8Array>();
  private readonly overrides = new Map<string, string>();
  private readonly defaults = new Map<string, string>([
    ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
    ['xml', 'application/xml'],
  ]);
  private media = 0;

  part(path: string, contentType: string, xml: string) {
    this.files.set(path, XML_HEAD + xml);
    this.overrides.set('/' + path, contentType);
  }

  rels(rels: Rels) {
    if (!rels.empty) this.files.set(rels.path, rels.xml());
  }

  /** Stores a picture and returns its path relative to word/. */
  addMedia(bytes: Uint8Array, ext: string, contentType: string): string {
    this.defaults.set(ext, contentType);
    const name = `media/image${++this.media}.${ext}`;
    this.files.set('word/' + name, bytes);
    return name;
  }

  contentTypes(): string {
    const d = [...this.defaults]
      .map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`)
      .join('');
    const o = [...this.overrides]
      .map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`)
      .join('');
    return `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${d}${o}</Types>`;
  }
}
