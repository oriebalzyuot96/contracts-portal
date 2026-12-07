import { StoryKind } from './body.enum';
import { anchorBox, anchorXml, textBoxGraphic } from './drawing-xml';
import { DocImportWarning } from './import-warning.enum';
import { Rels } from './parts';
import { DocModel } from './reader';
import { EscherProp, FspFlag } from './shapes.enum';
import { storyOfShape } from './shapes';
import { DocDrawings, Fspa, TextBoxStory } from './shapes.types';

/** What the shape writer needs from the conversion. */
export interface ShapeWriterHost {
  model: DocModel;
  drawings: DocDrawings;
  /** The XML of the paragraphs of [start, end) of the text, written as `kind`. */
  story(kind: StoryKind, rels: Rels, start: number, end: number): string;
  /** A placeholder for a floating picture whose bytes are read later. */
  floatingPicture(fspa: Fspa, pib: number, rels: Rels): string;
  nextShapeId(): number;
  warn(warning: DocImportWarning): void;
}

/**
 * Writes the floating shapes anchored at 0x08 characters: text boxes become wps text boxes holding
 * their story, pictures become anchored pictures, and anything else is reported as not converted.
 */
export class ShapeWriter {
  private readonly placed = new Set<TextBoxStory>();

  constructor(private readonly host: ShapeWriterHost) {}

  shape(cp: number, rels: Rels, special: boolean): string {
    const { drawings: d, model: m } = this.host;
    const fspa = d.anchors.get(cp);
    if (!fspa) {
      if (special) this.host.warn(DocImportWarning.ShapeNotConverted);
      return '';
    }
    // A shape missing from the drawing still shows its text box with the default line and fill.
    const shape = d.shapes.get(fspa.spid) ?? {
      spid: fspa.spid,
      type: 0,
      flags: 0,
      props: new Map(),
      clientTextId: null,
    };
    const hddBase = m.fib.ccpText + m.fib.ccpFtn;
    const header = cp >= hddBase && cp < hddBase + m.fib.ccpHdd;
    const story = storyOfShape(d, shape, header, shape.props.get(EscherProp.LTxid));
    if (story && !this.placed.has(story)) {
      this.placed.add(story);
      const box = anchorBox(fspa);
      if (!box.valid) this.host.warn(DocImportWarning.TextBoxGeometry);
      const id = this.host.nextShapeId();
      // Each text box story ends with a paragraph mark that is not part of it, as headers do.
      const content = this.host.story(StoryKind.TextBox, rels, story.start, story.end - 1);
      return anchorXml(fspa, id, `Text Box ${id}`, textBoxGraphic(shape, box.cx, box.cy, content));
    }
    const pib = shape.props.get(EscherProp.Pib);
    if (pib && !(shape.flags & FspFlag.Group)) return this.host.floatingPicture(fspa, pib, rels);
    this.host.warn(DocImportWarning.ShapeNotConverted);
    return '';
  }

  /** Text box stories no shape showed; their text is kept after the main text. */
  unplaced(rels: Rels): string {
    const lost = this.host.drawings.textBoxes.filter(t => !this.placed.has(t));
    if (lost.length) this.host.warn(DocImportWarning.TextBoxUnplaced);
    return lost.map(t => this.host.story(StoryKind.TextBox, rels, t.start, t.end - 1)).join('');
  }
}
