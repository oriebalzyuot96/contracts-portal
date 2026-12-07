import { DocProps, emptyProps, readProps, readTitle, writeProps, writeTitle } from './core-props';
import { DocxPackage } from './package';

/** The title, descriptive properties and file name of a document, with what was last saved. */
export class DocMeta {
  title = '';
  fileName = '';
  props: DocProps = emptyProps();
  private savedTitle = '';
  private savedProps = JSON.stringify(emptyProps());

  async read(pkg: DocxPackage) {
    this.title = this.savedTitle = await readTitle(pkg);
    this.props = await readProps(pkg);
    this.savedProps = JSON.stringify(this.props);
  }

  /** Writes what changed since the last read or write. */
  async write(pkg: DocxPackage) {
    if (this.title !== this.savedTitle) {
      await writeTitle(pkg, this.title);
      this.savedTitle = this.title;
    }
    const props = JSON.stringify(this.props);
    if (props !== this.savedProps) {
      await writeProps(pkg, this.props);
      this.savedProps = props;
    }
  }
}
