import { inject, Injectable, signal } from '@angular/core';
import type { StyleSpec } from '../../../engine/style-defs';
import type { ParagraphSpacing, SpacingPreset, StyleSet } from '../../../engine/style-sets';
import { DesignChoice } from '../../enums/design.enum';
import { InsertDialog } from '../../enums/editor-action.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { StyleDialogRequest } from '../../models/styles.models';
import { DesignStoreService } from '../design/design-store.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { ImproveService } from '../improve/improve.service';

/** The style commands load with the styles pane and dialog, not with the app. */
const styleCommands = () => import('../../../engine/style-edit');
const designCommands = () => import('../../../engine/style-sets');

/**
 * Word's styles: apply, new and modify (through the style dialog), delete, update to match the
 * selection and clear formatting. Changes to styles.xml are refused while every edit must be
 * tracked, since Word cannot record them as tracked changes.
 */
@Injectable()
export class StylesService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly design = inject(DesignStoreService);
  private readonly improve = inject(ImproveService);
  readonly dialog = signal<StyleDialogRequest | null>(null);
  /** The style set applied last in this session; null until one is, and after a reset. */
  readonly lastStyleSet = signal<StyleSet | null>(null);

  private allowed(): boolean {
    return !!this.session.editor && !this.session.refuseReadOnly() && !this.session.untracked();
  }

  openNew(): void {
    if (this.allowed()) this.dialog.set({ id: null });
  }

  openModify(id: string): void {
    if (this.allowed()) this.dialog.set({ id });
  }

  closeDialog(): void {
    this.dialog.set(null);
    this.session.focus();
  }

  /** Opens the styles pane, Word's Manage Styles. */
  openPane(): void {
    if (this.session.side() !== SidePanel.Styles) this.session.toggleSide(SidePanel.Styles);
  }

  /**
   * Applies a style to the paragraphs selected when it was asked for. The style code loads on first
   * use, and the user may have typed on (Enter, arrows) meanwhile: the style still goes where they
   * pressed the key, and the caret stays where it is now.
   */
  async apply(id: string): Promise<void> {
    const sel = this.session.editor?.sel;
    const asked = sel ? { anchor: { ...sel.anchor }, focus: { ...sel.focus } } : null;
    const m = await styleCommands();
    this.session.run((e) => {
      const now = { anchor: { ...e.sel.anchor }, focus: { ...e.sel.focus } };
      const moved = !!asked && (asked.anchor.pid !== now.anchor.pid || asked.focus.pid !== now.focus.pid || asked.anchor.off !== now.anchor.off || asked.focus.off !== now.focus.off);
      const live = !!asked && !!e.para(asked.anchor.pid) && !!e.para(asked.focus.pid);
      if (moved && live) e.setSelection(asked!.anchor, asked!.focus);
      if (!m.applyStyle(e, id)) this.feedback.info('WORD_EDITOR_MSG_STYLE_TABLE_ONLY');
      if (moved && live) e.setSelection(now.anchor, now.focus);
    });
  }

  /** Saves the dialog: a new style is applied to the selection, as in Word. */
  async save(id: string | null, spec: StyleSpec): Promise<void> {
    const m = await styleCommands();
    this.session.run((e) => (id ? m.modifyStyle(e, id, spec) : m.newStyle(e, spec)));
    this.closeDialog();
  }

  async remove(id: string, name: string): Promise<void> {
    if (!this.allowed()) return;
    const m = await styleCommands();
    this.session.run((e) => m.removeStyle(e, id));
    this.session.offerUndo('WORD_EDITOR_MSG_STYLE_DELETED', { name });
  }

  async updateToMatch(id: string): Promise<void> {
    if (!this.allowed()) return;
    const m = await styleCommands();
    this.session.run((e) => m.updateToMatch(e, id));
  }

  async clear(all: boolean): Promise<void> {
    if (!this.allowed()) return;
    const m = await styleCommands();
    this.session.run((e) => m.clearFormatting(e, all));
  }

  /** Design > Style Sets: the document's default and heading fonts, sizes and colours. */
  async styleSet(set: string): Promise<void> {
    if (!set || !this.allowed()) return;
    if (set === DesignChoice.Gallery) return this.session.insertDialog.set(InsertDialog.StyleSets);
    if (set === DesignChoice.Themes) return this.session.insertDialog.set(InsertDialog.Theme);
    if (set === DesignChoice.SetDefault) return this.setAsDefault();
    if (set === DesignChoice.ClearDefault) return this.clearDefault();
    if (set === DesignChoice.Improve) return this.improve.open();
    const m = await designCommands();
    if (!m.STYLE_SETS.includes(set as StyleSet)) return;
    this.session.run((e) => m.applyStyleSet(e, set as StyleSet));
    this.lastStyleSet.set(set as StyleSet);
  }

  /** Design > Set as Default: new blank documents in this browser start with this theme, style set and spacing. */
  async setAsDefault(): Promise<void> {
    if (!this.session.editor) return;
    if (await this.design.captureDefaults(this.lastStyleSet())) this.feedback.success('WORD_EDITOR_DESIGN_DEFAULT_SAVED');
    else this.feedback.info('WORD_EDITOR_DESIGN_DEFAULT_NOT_SAVED');
  }

  clearDefault(): void {
    this.design.setDefaults(null);
    this.feedback.success('WORD_EDITOR_DESIGN_DEFAULT_CLEARED');
  }

  /** Design > Style Sets > Reset: the styles the document had before any set or spacing was applied here. */
  async resetStyles(): Promise<void> {
    if (!this.allowed()) return;
    const m = await designCommands();
    this.session.run((e) => m.resetStyles(e));
    this.lastStyleSet.set(null);
  }

  /** Design > Paragraph Spacing: the document's default space after and line spacing. */
  async paragraphSpacing(preset: string): Promise<void> {
    if (!preset || !this.allowed()) return;
    if (preset === DesignChoice.Custom) return this.session.insertDialog.set(InsertDialog.ParagraphSpacing);
    const m = await designCommands();
    if (!m.SPACING_PRESETS.includes(preset as SpacingPreset)) return;
    this.session.run((e) => m.applyParagraphSpacing(e, preset as SpacingPreset));
  }

  /** Design > Paragraph Spacing > Custom: space before and after in twips, line spacing in 240ths of a line. */
  async customSpacing(spacing: ParagraphSpacing): Promise<void> {
    if (!this.allowed()) return;
    const m = await designCommands();
    this.session.run((e) => m.applyCustomSpacing(e, spacing));
  }
}
