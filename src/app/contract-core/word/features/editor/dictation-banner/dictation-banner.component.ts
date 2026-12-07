import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DictationEditsService } from '../../../core/services/dictation/dictation-edits.service';
import { DictationService } from '../../../core/services/dictation/dictation.service';
import { SILENCE_CHOICES } from '../../../core/services/dictation/constants/dictation.constants';
import { SilenceSeconds } from '../../../core/services/dictation/types/dictation.types';
import { MicLevelService } from '../../../core/services/dictation/mic-level.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { TranslationKey } from '../../../core/i18n/translation-key';
import { keepEditorFocus } from '../../../core/utils/focus.util';
import { spokenMarks } from '../../../engine/dictation-text';
import { VoiceGroup, voiceCommandGroups, VoiceHelpAction } from '../../../engine/voice-commands';
import { VoiceActionsService } from '../../../core/services/dictation/voice-actions.service';
import { VoiceDictionaryService } from '../../../core/services/dictation/voice-dictionary.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Switch } from '../../../shared/ui/switch/switch.component';

/** What each voice command does, for the help list. */
const COMMAND_LABELS: Record<VoiceHelpAction, TranslationKey> = {
  deleteWord: 'WORD_EDITOR_VOICE_DELETE_WORD',
  deleteThat: 'WORD_EDITOR_VOICE_DELETE_THAT',
  undo: 'WORD_EDITOR_UNDO',
  redo: 'WORD_EDITOR_REDO',
  selectParagraph: 'WORD_EDITOR_VOICE_SELECT_PARAGRAPH',
  bold: 'WORD_EDITOR_BOLD',
  italic: 'WORD_EDITOR_ITALIC',
  underline: 'WORD_EDITOR_UNDERLINE',
  heading1: 'WORD_EDITOR_VOICE_HEADING_1',
  heading2: 'WORD_EDITOR_VOICE_HEADING_2',
  normal: 'WORD_EDITOR_VOICE_NORMAL',
  bullets: 'WORD_EDITOR_BULLETS',
  numbers: 'WORD_EDITOR_NUMBERS',
  stop: 'WORD_EDITOR_DICTATE_STOP',
  today: 'WORD_EDITOR_VOICE_TODAY',
  hijri: 'WORD_EDITOR_VOICE_HIJRI',
  table: 'WORD_EDITOR_VOICE_TABLE',
  pageBreak: 'WORD_EDITOR_PAGE_BREAK',
  variable: 'WORD_EDITOR_VOICE_VARIABLE',
  readClause: 'WORD_EDITOR_VOICE_READ_CLAUSE',
  readComments: 'WORD_EDITOR_VOICE_READ_COMMENTS',
  readComment: 'WORD_EDITOR_VOICE_READ_COMMENT',
  readPage: 'WORD_EDITOR_VOICE_READ_PAGE',
  readSelection: 'WORD_EDITOR_VOICE_READ_SELECTION',
  stopReading: 'WORD_EDITOR_READ_STOP',
  goToPage: 'WORD_EDITOR_VOICE_GO_TO_PAGE',
  nextClause: 'WORD_EDITOR_VOICE_NEXT_CLAUSE',
  prevClause: 'WORD_EDITOR_VOICE_PREV_CLAUSE',
  docStart: 'WORD_EDITOR_VOICE_DOC_START',
  docEnd: 'WORD_EDITOR_VOICE_DOC_END',
  nextTable: 'WORD_EDITOR_VOICE_NEXT_TABLE',
  fill: 'WORD_EDITOR_VOICE_FILL',
  addComment: 'WORD_EDITOR_VOICE_ADD_COMMENT',
  acceptChange: 'WORD_EDITOR_VOICE_ACCEPT_CHANGE',
  rejectChange: 'WORD_EDITOR_VOICE_REJECT_CHANGE',
  nextChange: 'WORD_EDITOR_VOICE_NEXT_CHANGE',
  acceptAll: 'WORD_EDITOR_VOICE_ACCEPT_ALL',
  rejectAll: 'WORD_EDITOR_VOICE_REJECT_ALL',
  find: 'WORD_EDITOR_VOICE_FIND',
  replace: 'WORD_EDITOR_VOICE_REPLACE',
  yes: 'WORD_EDITOR_VOICE_YES',
  no: 'WORD_EDITOR_VOICE_NO',
};

const GROUP_LABELS: Record<VoiceGroup, TranslationKey> = {
  editing: 'WORD_EDITOR_VOICE_GROUP_EDITING',
  formatting: 'WORD_EDITOR_VOICE_GROUP_FORMATTING',
  inserting: 'WORD_EDITOR_VOICE_GROUP_INSERTING',
  reading: 'WORD_EDITOR_VOICE_GROUP_READING',
  navigating: 'WORD_EDITOR_VOICE_GROUP_NAVIGATING',
  variables: 'WORD_EDITOR_VOICE_GROUP_VARIABLES',
  comments: 'WORD_EDITOR_VOICE_GROUP_COMMENTS',
  review: 'WORD_EDITOR_VOICE_GROUP_REVIEW',
  findReplace: 'WORD_EDITOR_VOICE_GROUP_FIND',
  dictation: 'WORD_EDITOR_VOICE_GROUP_DICTATION',
};

const BREAK_LABELS: Record<'line' | 'paragraph', TranslationKey> = {
  line: 'WORD_EDITOR_VOICE_NEW_LINE',
  paragraph: 'WORD_EDITOR_VOICE_NEW_PARAGRAPH',
};

/**
 * The bar shown while dictating: what is being heard, the microphone level, the last phrase with
 * its Undo, and the dictation choices (silence stop, punctuation only, the commands help).
 */
@Component({
  selector: 'dc-wce-dictation-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, Switch, TranslatePipe],
  templateUrl: './dictation-banner.component.html',
  styleUrl: './dictation-banner.component.scss',
})
export class DictationBanner {
  protected readonly dictation = inject(DictationService);
  protected readonly edits = inject(DictationEditsService);
  protected readonly mic = inject(MicLevelService);
  protected readonly voice = inject(VoiceActionsService);
  protected readonly dictionary = inject(VoiceDictionaryService);
  private readonly i18n = inject(I18nService);
  protected readonly keepFocus = keepEditorFocus;
  protected readonly helpOpen = signal(false);

  protected readonly title = computed<TranslationKey>(() => {
    const ar = this.dictation.lang() === 'ar-SA';
    if (this.dictation.mixed())
      return ar
        ? 'WORD_EDITOR_DICTATE_LISTENING_MIXED_AR'
        : 'WORD_EDITOR_DICTATE_LISTENING_MIXED_EN';
    return ar ? 'WORD_EDITOR_DICTATE_LISTENING_AR' : 'WORD_EDITOR_DICTATE_LISTENING_EN';
  });
  protected readonly levelPercent = computed(() => Math.round(this.mic.level() * 100));
  protected readonly silenceOptions: DropdownOption<SilenceSeconds>[] = SILENCE_CHOICES.map(s => ({
    value: s,
    label: s
      ? this.i18n.t('WORD_EDITOR_DICTATE_SILENCE_SECONDS', { n: s })
      : this.i18n.t('WORD_EDITOR_DICTATE_SILENCE_OFF'),
    testId: `dictation-silence-${s}`,
  }));
  /** The commands and punctuation the language being heard understands. */
  /** Every command the language being heard understands, grouped as Word's help groups them. */
  protected readonly groups = computed(() =>
    voiceCommandGroups(this.dictation.lang()).map(g => ({
      heading: GROUP_LABELS[g.group],
      commands: g.commands.map(c => ({
        say: c.say,
        also: c.also.join(' · '),
        label: COMMAND_LABELS[c.action],
      })),
    }))
  );
  protected readonly chipText = computed(() => {
    const c = this.voice.chip();
    return c ? this.i18n.t(c.key, c.params) : '';
  });
  protected readonly marks = computed(() =>
    spokenMarks(this.dictation.lang()).map(m => ({
      say: m.say,
      mark: m.out === 'line' || m.out === 'paragraph' ? null : m.out,
      label: m.out === 'line' || m.out === 'paragraph' ? BREAK_LABELS[m.out] : null,
    }))
  );

  protected openDictionary() {
    this.helpOpen.set(false);
    this.dictionary.dialogOpen.set(true);
  }

  protected switchLang() {
    this.dictation.switchTo(this.dictation.lang() === 'ar-SA' ? 'en-US' : 'ar-SA');
  }
}
