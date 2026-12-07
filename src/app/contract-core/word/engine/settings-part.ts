import { DocxPackage } from './package';
import { DocProtection, readProtection } from './protection';
import { NoteSettings, readNoteSettings, writeNoteKind } from './note-settings';
import { placeSetting } from './settings-order';
import { attr, child, kids, make, onOff, parseXml, serializeXml, W_NS } from './xml';

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const SETTINGS_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml';

/**
 * word/settings.xml and the two settings the editor changes: w:trackRevisions, so Word keeps
 * tracking too, and w:documentProtection, so Word keeps protecting too. Each is written back in
 * its schema place; a document without the part gets one on the first change. Even and odd
 * headers, automatic hyphenation and the page colour's display flag are written the same way.
 */
export class SettingsPart {
  trackRevisions: boolean;
  /** Restrict editing (w:documentProtection), as read or as last set. */
  protection: DocProtection | null;
  private trackingTouched = false;
  private protectionTouched = false;
  private evenAndOdd: boolean | null = null;
  private flags = new Map<string, boolean>();
  private values = new Map<string, string | null>();
  private defaultTab: number | null = null;
  /** Document variables (w:docVars), by name. */
  docVars = new Map<string, string>();
  private docVarsTouched = false;
  /** How footnotes and endnotes are numbered (w:footnotePr and w:endnotePr). */
  notes: NoteSettings;
  private notesTouched = false;
  /** The text this object last wrote to the package, so an unchanged part is not stored again. */
  private written: string | null = null;

  constructor(private pkg: DocxPackage, private path: string | null, private doc: Document | null) {
    const root = doc?.documentElement;
    this.trackRevisions = onOff(child(root, 'trackRevisions')) === true;
    this.protection = readProtection(root);
    this.notes = readNoteSettings(root);
    for (const v of kids(child(root, 'docVars'))) {
      const name = attr(v, 'name');
      if (v.localName === 'docVar' && name) this.docVars.set(name, attr(v, 'val') ?? '');
    }
  }

  /** Replaces every document variable; an empty map removes w:docVars. */
  setDocVars(vars: Map<string, string>) {
    this.docVars = new Map(vars);
    this.docVarsTouched = true;
  }

  setTracking(on: boolean) {
    this.trackRevisions = on;
    this.trackingTouched = true;
  }

  /** Replaces w:documentProtection; null removes it. */
  setProtection(el: Element | null) {
    // A detached settings root holding the one element reads like the real part.
    const wrapper = el ? make('settings') : null;
    if (el) wrapper!.appendChild(el.cloneNode(true));
    this.protection = readProtection(wrapper);
    this.protectionTouched = true;
  }

  /** w:evenAndOddHeaders: even pages use their own header and footer. */
  setEvenAndOdd(on: boolean) {
    this.evenAndOdd = on;
  }

  /** An on/off setting such as w:autoHyphenation or w:displayBackgroundShape, written on the next save. */
  setFlag(name: 'autoHyphenation' | 'displayBackgroundShape' | 'mirrorMargins' | 'gutterAtTop' | 'doNotHyphenateCaps', on: boolean) {
    this.flags.set(name, on);
  }

  /** A setting that holds one number in w:val, written on the next save; null removes it. */
  setValue(name: 'hyphenationZone' | 'consecutiveHyphenLimit', val: number | null) {
    this.values.set(name, val === null ? null : String(Math.round(val)));
  }

  /** Every hyphenation setting at once; the zone comes in pixels and is written in twips, and a limit of 0 removes the limit. */
  setHyphenation(h: { auto: boolean; zone: number; limit: number; caps: boolean }) {
    this.setFlag('autoHyphenation', h.auto);
    this.setFlag('doNotHyphenateCaps', !h.caps);
    this.setValue('hyphenationZone', h.zone * 15);
    this.setValue('consecutiveHyphenLimit', h.limit > 0 ? h.limit : null);
  }

  setNotes(notes: NoteSettings) {
    this.notes = notes;
    this.notesTouched = true;
  }

  /** The default tab stop in twips (w:defaultTabStop), written on the next save. */
  setDefaultTab(twips: number) {
    this.defaultTab = Math.max(1, Math.round(twips));
  }

  async write(mainPart: string) {
    if (!this.trackingTouched && !this.protectionTouched && this.evenAndOdd === null && !this.flags.size && !this.values.size && !this.docVarsTouched && !this.notesTouched && this.defaultTab === null) return;
    const isNew = !this.doc;
    const doc = this.doc ?? parseXml(`<w:settings xmlns:w="${W_NS}"/>`);
    const root = doc.documentElement;
    if (this.trackingTouched) {
      child(root, 'trackRevisions')?.remove();
      if (this.trackRevisions) placeSetting(root, make('trackRevisions'));
    }
    if (this.protectionTouched) {
      child(root, 'documentProtection')?.remove();
      if (this.protection) placeSetting(root, doc.importNode(this.protection.el, true));
      this.protection = readProtection(root);
      this.protectionTouched = false;
    }
    if (this.evenAndOdd !== null) {
      child(root, 'evenAndOddHeaders')?.remove();
      if (this.evenAndOdd) placeSetting(root, make('evenAndOddHeaders'));
      this.evenAndOdd = null;
    }
    for (const [name, on] of this.flags) {
      child(root, name)?.remove();
      if (on) placeSetting(root, make(name));
    }
    this.flags.clear();
    for (const [name, val] of this.values) {
      child(root, name)?.remove();
      if (val !== null) placeSetting(root, make(name, { val }));
    }
    this.values.clear();
    if (this.defaultTab !== null) {
      child(root, 'defaultTabStop')?.remove();
      placeSetting(root, make('defaultTabStop', { val: String(this.defaultTab) }));
      this.defaultTab = null;
    }
    if (this.notesTouched) {
      for (const [name, s] of [['footnotePr', this.notes.foot], ['endnotePr', this.notes.end]] as const) {
        const existing = child(root, name);
        const el = writeNoteKind(root, name, s);
        if (el && !existing) placeSetting(root, doc.importNode(el, true));
        else if (!el) existing?.remove();
      }
      this.notesTouched = false;
    }
    if (this.docVarsTouched) {
      child(root, 'docVars')?.remove();
      if (this.docVars.size) {
        const list = make('docVars');
        for (const [name, val] of this.docVars) list.appendChild(make('docVar', { name, val }));
        placeSetting(root, doc.importNode(list, true));
      }
      this.docVarsTouched = false;
    }
    const path = this.path ?? 'word/settings.xml';
    const text = serializeXml(doc);
    if (text !== this.written) {
      this.pkg.write(path, text);
      this.written = text;
    }
    if (isNew) {
      await this.pkg.addRelationship(mainPart, `${REL}/settings`, 'settings.xml');
      await this.pkg.setContentType(path, SETTINGS_TYPE);
      this.path = path;
      this.doc = doc;
    }
  }
}
