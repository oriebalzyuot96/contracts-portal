import { computed, inject, Injectable, signal } from '@angular/core';
import { applyRules, ClauseRule } from '../../../engine/conditions';
import { fillBlocks } from '../../../engine/placeholders';
import { Paragraph, paragraphLength } from '../../../engine/model';
import { TafqeetLang } from '../../../engine/tafqeet.enum';
import { checkTemplate, directBold, TemplateIssue } from '../../../engine/template-check';
import { formatValue, sampleValue, validateValue, VariableSpec } from '../../../engine/variables';
import { ContractAction } from '../../enums/editor-action.enum';
import { EditorMode } from '../../enums/editor-mode.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import type { PreviewProblem, PreviewState } from './models/contract-tools.model';
import { PreviewKind } from '../../enums/preview-kind.enum';
import { RuleOp } from '../../../engine/conditions.enum';
import { RULE_OP_LABELS } from '../../../shared/constants/variable-labels.constants';

/**
 * The contract tools: amounts in words, the template check, conditional clauses and their
 * preview, typed variables and the fill preview, and bilingual layout. Rules are only previewed
 * here; applying them when contracts are generated is the server's work.
 */
@Injectable()
export class ContractToolsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  /** Keys the host says a template may use; empty accepts any key. */
  readonly knownKeys = signal<readonly string[]>([]);
  readonly conditionOpen = signal(false);
  /** The placeholder whose variable settings are open. */
  readonly variableKey = signal<string | null>(null);
  readonly preview = signal<PreviewState | null>(null);
  readonly bilingualMode = signal(false);
  /** Bumped when the page layout may have moved, so overlays place themselves again. */
  readonly layoutTick = signal(0);
  private before: { mode: EditorMode } | null = null;

  /** The template check, rebuilt with the debounced document stats like the accessibility checker. */
  readonly issues = computed<TemplateIssue[]>(() => {
    this.session.stats();
    this.session.template();
    this.session.fields();
    this.knownKeys();
    return this.check();
  });

  action(a: string) {
    switch (a) {
      case ContractAction.WordsAr:
        return void this.writeInWords(TafqeetLang.Ar, false);
      case ContractAction.WordsEn:
        return void this.writeInWords(TafqeetLang.En, false);
      case ContractAction.WordsArLinked:
        return void this.writeInWords(TafqeetLang.Ar, true);
      case ContractAction.WordsEnLinked:
        return void this.writeInWords(TafqeetLang.En, true);
      case ContractAction.UpdateAmounts:
        return this.updateAmounts();
      case ContractAction.Check:
        return void this.session.openSide(SidePanel.TemplateCheck);
      case ContractAction.Condition:
        return this.openCondition();
      case ContractAction.RemoveCondition:
        return this.removeCondition();
      case ContractAction.PreviewRules:
        return this.togglePreview(PreviewKind.Rules);
      case ContractAction.FillPreview:
        return this.togglePreview(PreviewKind.Fill);
      case ContractAction.GenerateRules:
      case ContractAction.SaveTypes:
        return this.comingSoon();
      case ContractAction.Bilingual:
        return this.bilingual();
      case ContractAction.BilingualMode:
        return this.toggleBilingualMode();
    }
  }

  comingSoon() {
    this.feedback.info('WORD_EDITOR_MSG_COMING_SOON');
  }

  // ---- amounts in words ----

  /** Writes the figure (or placeholder) at the caret in words; false with a notice when there is none. */
  writeInWords(lang: TafqeetLang, linked: boolean): boolean {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly()) return false;
    const key = ed.placeholderAtCaret()?.key;
    const spec = key ? this.spec(key) : undefined;
    const sample = Number(this.values()[key ?? ''] ?? (spec ? sampleValue(spec) : 0)) || 0;
    let done = false;
    this.session.run(
      e =>
        (done = e.writeAmountInWords(
          lang,
          linked,
          this.i18n.t('WORD_EDITOR_AMOUNT_WORDS_ALIAS'),
          sample
        ))
    );
    if (!done)
      this.feedback.info(
        key ? 'WORD_EDITOR_MSG_WORDS_LINK_PLACEHOLDER' : 'WORD_EDITOR_MSG_NO_AMOUNT'
      );
    return done;
  }

  private updateAmounts() {
    const view = this.session.view;
    if (!view || this.session.refuseReadOnly()) return;
    let n = 0;
    this.session.run(e => (n = e.updateAllFields(view.pageOf)));
    this.feedback.info(n ? 'WORD_EDITOR_MSG_REFS_UPDATED' : 'WORD_EDITOR_MSG_REFS_CURRENT', { n });
  }

  // ---- template check ----

  /** The template's problems now; the host may call this before saving. */
  check(): TemplateIssue[] {
    const { editor, doc } = this.session;
    if (!editor || !doc) return [];
    return checkTemplate({
      blocks: doc.body,
      syntax: this.session.placeholderSyntax(),
      knownKeys: this.knownKeys(),
      headingLevel: (p: Paragraph) => editor.headingLevel(p),
      isBold: (p, i) =>
        directBold(p.inlines[i].rPr) || doc.styles.run(p.inlines[i].rPr, p.pPr).bold,
      fields: doc.signatureFields,
      signers: doc.signers,
    });
  }

  goTo(i: TemplateIssue) {
    const { editor, view } = this.session;
    if (!editor || !view || i.pid === null) return;
    if (editor.story) view.exitStory();
    const p = editor.para(i.pid);
    if (!p) return;
    if (i.end > i.start) view.reveal(p, i.start, i.end);
    else view.revealAtTop(p);
  }

  // ---- conditional clauses ----

  openCondition() {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_REF_BODY_ONLY');
    this.conditionOpen.set(true);
  }

  currentRule(): ClauseRule | null {
    return this.session.editor?.conditionAt()?.rule ?? null;
  }

  applyRule(rule: ClauseRule): boolean {
    let done = false;
    const alias = this.ruleText(rule);
    this.session.run(e => (done = e.setConditionalRule(rule, alias)));
    if (!done) this.feedback.info('WORD_EDITOR_MSG_CONDITION_MIXED');
    else this.layoutTick.update(n => n + 1);
    return done;
  }

  removeCondition() {
    let done = false;
    this.session.run(e => (done = e.removeConditionalRule()));
    if (!done) this.feedback.info('WORD_EDITOR_MSG_NO_CONDITION');
    this.layoutTick.update(n => n + 1);
  }

  /** A rule as people read it, also the alias Word shows on the control. */
  ruleText(rule: ClauseRule): string {
    const op = this.i18n.t(RULE_OP_LABELS[rule.op]);
    return rule.op === RuleOp.Empty
      ? `${rule.variable} ${op}`
      : `${rule.variable} ${op} ${rule.value}`;
  }

  // ---- variables and previews ----

  spec(key: string): VariableSpec | undefined {
    return this.session.doc?.variables.find(v => v.key === key);
  }

  openVariable(key: string) {
    this.variableKey.set(key);
  }

  saveVariable(spec: VariableSpec | null, key: string) {
    this.session.run(e => e.setVariable(key, spec));
    this.session.dirty.set(true);
  }

  /** Values a preview uses: typed in the panel, else each variable's default or example. */
  values(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const v of this.session.doc?.variables ?? []) out[v.key] = sampleValue(v);
    for (const [k, v] of Object.entries(this.session.placeholderValues()))
      if (typeof v === 'string' && v.trim()) out[k] = v;
    return out;
  }

  /** The values as a generated contract writes them: each typed variable in its own format. */
  formatted(values: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      const spec = this.spec(k);
      out[k] = spec ? formatValue(spec, v) : v;
    }
    return out;
  }

  togglePreview(kind: PreviewKind) {
    if (this.preview()) {
      const same = this.preview()!.kind === kind;
      this.endPreview();
      if (same) return;
    }
    this.startPreview(kind);
  }

  /**
   * Shows the document as a generated contract would read: clauses whose rule fails left out and
   * placeholders filled with the preview values in their format, read only, until it is closed.
   */
  startPreview(kind: PreviewKind) {
    const { editor, doc, view } = this.session;
    if (!editor || !doc || !view || doc.previewing) return;
    const values = this.values();
    const problems: PreviewProblem[] = [];
    for (const f of this.session.template().values) {
      const spec = this.spec(f.key);
      const value = values[f.key] ?? '';
      const error = spec ? validateValue(spec, value) : value ? null : 'missing';
      if (error) problems.push({ key: f.key, value, error });
    }
    const formatted = this.formatted(values);
    if (editor.story) view.exitStory();
    const before = editor.paragraphs().length;
    this.before = { mode: this.session.mode() };
    doc.beginPreview(applyRules(doc.body, values));
    editor.setStory(null);
    const hidden = before - editor.paragraphs().length;
    fillBlocks(doc.body, [formatted], editor);
    editor.rewriteAmounts(values);
    editor.setStory(null);
    this.preview.set({ kind, problems, hidden: Math.max(0, hidden) });
    this.session.hooks.mode?.(EditorMode.View);
    view.relayout();
  }

  endPreview() {
    const { editor, doc, view } = this.session;
    if (!doc?.previewing) return this.preview.set(null);
    doc.endPreview();
    editor?.setStory(null);
    this.preview.set(null);
    this.session.hooks.mode?.(this.before?.mode ?? EditorMode.Edit);
    this.before = null;
    view?.relayout();
  }

  // ---- bilingual ----

  bilingual() {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnlyNamed() || this.session.untracked()) return;
    let done = false;
    this.session.run(
      e => (done = e.convertToBilingual(this.i18n.t('WORD_EDITOR_BILINGUAL_ALIAS')))
    );
    if (done) this.bilingualMode.set(true);
    else this.feedback.info('WORD_EDITOR_MSG_BILINGUAL_SELECT');
  }

  toggleBilingualMode() {
    this.bilingualMode.update(v => !v);
    this.feedback.info(
      this.bilingualMode() ? 'WORD_EDITOR_MSG_BILINGUAL_ON' : 'WORD_EDITOR_MSG_BILINGUAL_OFF'
    );
  }

  /** Enter in bilingual mode inside a bilingual table adds a matching row; true when it did. */
  bilingualEnter(e: KeyboardEvent): boolean {
    if (
      !this.bilingualMode() ||
      e.key !== 'Enter' ||
      e.shiftKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return false;
    const ed = this.session.editor;
    if (!ed?.inBilingualTable() || !this.session.canEdit()) return false;
    if (!ed.collapsed || ed.sel.focus.off < paragraphLength(ed.currentPara())) return false;
    this.session.run(x => x.bilingualEnter());
    return true;
  }
}
