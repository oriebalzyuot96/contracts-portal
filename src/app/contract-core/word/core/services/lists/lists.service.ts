import { inject, Injectable, signal } from '@angular/core';
import type { ListSpec } from '../../../engine/list-defs';
import { formatNumber } from '../../../engine/numbering';
import { LIST_PRESETS } from '../../../shared/constants/list-presets.constants';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { ListGallery, ListMenuAction } from '../../enums/styles.enum';
import { ListDialogRequest, PresetLevel, RecentList } from '../../models/styles.models';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';

/** The list commands load when a gallery is first used, not with the app. */
const listCommands = () => import('../../../engine/list-edit');
const RECENT_MAX = 4;
const PRESET = 'preset:';
const RECENT = 'recent:';

/** How a level reads for the numbers 1, 1, 1 above it: "1.", "أ)", "1.1.". */
const sample = (levels: PresetLevel[], i: number, n = 1) =>
  levels[i].format === 'bullet' ? levels[i].text : levels[i].text.replace(/%(\d)/g, (_, d) => formatNumber(+d - 1 === i ? n : 1, levels[+d - 1]?.format ?? 'decimal'));

/**
 * Word's bullet, numbering and multilevel galleries: a library, recently used definitions,
 * "Define New…", and Restart / Continue / Set Numbering Value for the list at the caret.
 */
@Injectable()
export class ListsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  readonly dialog = signal<ListDialogRequest | null>(null);
  readonly valueDialog = signal(false);
  readonly recent = signal<RecentList[]>([]);

  /** Gallery entries: recent definitions, the library, then the commands. */
  options(gallery: ListGallery): DropdownOption[] {
    const t = this.i18n.t.bind(this.i18n);
    const label = (levels: PresetLevel[], multi: boolean) =>
      multi ? [0, 1, 2].map((i) => sample(levels, i)).join(' / ') : [1, 2, 3].map((n) => sample(levels, 0, n)).join(' ');
    const recent = this.recent()
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.gallery === gallery)
      .slice(0, RECENT_MAX)
      .map(({ r, i }) => ({ value: RECENT + i, label: t('WORD_EDITOR_LIST_RECENT', { label: label(r.spec.levels, r.spec.multi) }), testId: `list-recent-${i}` }));
    const presets = LIST_PRESETS.filter((p) => p.gallery === gallery).map((p) => {
      const text = label(p.levels, p.multi);
      return { value: PRESET + p.id, label: p.levels[0].style ? t('WORD_EDITOR_LIST_LINKED_HEADINGS', { sample: text }) : text, testId: `list-preset-${p.id}` };
    });
    const define = gallery === ListGallery.Bullet ? 'WORD_EDITOR_LIST_DEFINE_BULLET' : gallery === ListGallery.Number ? 'WORD_EDITOR_LIST_DEFINE_NUMBER' : 'WORD_EDITOR_LIST_DEFINE_MULTI';
    const commands: DropdownOption[] = [{ value: ListMenuAction.Define, label: t(define), testId: `list-define-${gallery}` }];
    if (gallery !== ListGallery.Bullet) {
      commands.push(
        { value: ListMenuAction.Restart, label: t('WORD_EDITOR_LIST_RESTART'), testId: 'list-restart' },
        { value: ListMenuAction.Continue, label: t('WORD_EDITOR_LIST_CONTINUE'), testId: 'list-continue' },
        { value: ListMenuAction.SetValue, label: t('WORD_EDITOR_LIST_SET_VALUE'), testId: 'list-set-value' },
      );
    }
    return [...recent, ...presets, ...commands];
  }

  async pick(gallery: ListGallery, value: string): Promise<void> {
    if (!this.session.editor || this.session.refuseReadOnly()) return;
    if (value.startsWith(RECENT)) return this.apply(gallery, this.recent()[+value.slice(RECENT.length)].spec);
    if (value.startsWith(PRESET)) return this.apply(gallery, await this.presetSpec(value.slice(PRESET.length)));
    if (this.session.untracked()) return;
    if (value === ListMenuAction.Define) return this.define(gallery);
    if (value === ListMenuAction.SetValue) return this.valueDialog.set(true);
    const m = await listCommands();
    let done = false;
    this.session.run((e) => (done = value === ListMenuAction.Restart ? m.restartList(e, null) : m.continueList(e)));
    if (!done) this.feedback.info(value === ListMenuAction.Continue ? 'WORD_EDITOR_MSG_NO_EARLIER_LIST' : 'WORD_EDITOR_MSG_NOT_IN_LIST');
  }

  private async presetSpec(id: string): Promise<ListSpec> {
    const preset = LIST_PRESETS.find((p) => p.id === id)!;
    return (await listCommands()).listSpec(preset.multi, preset.levels);
  }

  /** Applies a definition to the selection and keeps it at the top of its gallery. */
  async apply(gallery: ListGallery, spec: ListSpec): Promise<void> {
    if (this.session.untracked()) return;
    const m = await listCommands();
    this.session.run((e) => m.applyList(e, spec));
    const json = JSON.stringify(spec);
    this.recent.update((list) => [{ gallery, spec }, ...list.filter((r) => JSON.stringify(r.spec) !== json)].slice(0, RECENT_MAX * 3));
  }

  /** "Define New…": starts from the list at the caret when it is of this kind, else from the first library entry. */
  async define(gallery: ListGallery): Promise<void> {
    const ed = this.session.editor;
    if (!ed) return;
    const m = await listCommands();
    const here = m.listAtCaret(ed);
    const bullet = here?.levels[0].format === 'bullet';
    const fits = here && (gallery === ListGallery.Multi ? here.multi : !here.multi && bullet === (gallery === ListGallery.Bullet));
    this.dialog.set({ gallery, spec: fits ? here : await this.presetSpec(LIST_PRESETS.find((p) => p.gallery === gallery)!.id) });
  }

  closeDialog(): void {
    this.dialog.set(null);
    this.valueDialog.set(false);
    this.session.focus();
  }

  async setValue(value: number): Promise<void> {
    const m = await listCommands();
    let done = false;
    this.session.run((e) => (done = m.restartList(e, value)));
    this.closeDialog();
    if (!done) this.feedback.info('WORD_EDITOR_MSG_NOT_IN_LIST');
  }
}
