import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DocPropField, DocPropsTab } from '../../../core/enums/doc-props-dialog.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { CustomProp, DocProps } from '../../../engine/core-props';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { IconName } from '../../../shared/ui/icon/icon-name.enum';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { PropRow } from './models/properties-dialog.model';

/**
 * File > Properties: the title, subject, author, keywords, comments and category, the custom
 * name/value properties that DOCPROPERTY fields read, and the document statistics.
 */
@Component({
  selector: 'dc-wce-properties-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './properties-dialog.component.html',
})
export class PropertiesDialog {
  protected readonly Tab = DocPropsTab;
  protected readonly Icon = IconName;
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly doc = this.session.editor!.doc;
  protected readonly values = signal<Record<DocPropField, string>>({
    [DocPropField.Title]: this.doc.title,
    [DocPropField.Subject]: this.doc.props.subject,
    [DocPropField.Author]: this.doc.props.author,
    [DocPropField.Keywords]: this.doc.props.keywords,
    [DocPropField.Comments]: this.doc.props.comments,
    [DocPropField.Category]: this.doc.props.category,
  });
  protected readonly custom = signal<CustomProp[]>(this.doc.props.custom.map(c => ({ ...c })));
  protected readonly tab = signal(DocPropsTab.General);
  protected readonly stats = this.session.editor!.stats();
  protected readonly pages = this.session.pageCount();
  protected readonly modified = this.doc.modified
    ? new Date(this.doc.modified).toLocaleString()
    : '';

  protected readonly rows: PropRow[] = [
    { field: DocPropField.Title, label: this.t('WORD_EDITOR_PROPS_TITLE') },
    { field: DocPropField.Subject, label: this.t('WORD_EDITOR_PROPS_SUBJECT') },
    { field: DocPropField.Author, label: this.t('WORD_EDITOR_PROPS_AUTHOR') },
    { field: DocPropField.Keywords, label: this.t('WORD_EDITOR_PROPS_KEYWORDS') },
    { field: DocPropField.Comments, label: this.t('WORD_EDITOR_PROPS_COMMENTS') },
    { field: DocPropField.Category, label: this.t('WORD_EDITOR_PROPS_CATEGORY') },
  ];
  protected readonly tabOptions: SegmentOption<DocPropsTab>[] = [
    {
      value: DocPropsTab.General,
      label: this.t('WORD_EDITOR_PROPS_TAB_GENERAL'),
      testId: 'props-tab-general',
    },
    {
      value: DocPropsTab.Custom,
      label: this.t('WORD_EDITOR_PROPS_TAB_CUSTOM'),
      testId: 'props-tab-custom',
    },
    {
      value: DocPropsTab.Statistics,
      label: this.t('WORD_EDITOR_PROPS_TAB_STATS'),
      testId: 'props-tab-stats',
    },
  ];

  protected readonly result = computed(() => {
    const v = this.values();
    const props: DocProps = {
      subject: v.subject,
      keywords: v.keywords,
      author: v.author,
      comments: v.comments,
      category: v.category,
      custom: this.custom().filter(c => c.name.trim()),
    };
    return { title: v.title.trim(), props };
  });
  protected readonly changed = computed(() => {
    const r = this.result();
    return (
      r.title !== this.doc.title || JSON.stringify(r.props) !== JSON.stringify(this.doc.props)
    );
  });

  protected setField(field: DocPropField, value: string): void {
    this.values.update(v => ({ ...v, [field]: value }));
  }

  protected addCustom(): void {
    this.custom.update(list => [...list, { name: '', value: '' }]);
  }

  protected setCustom(index: number, key: keyof CustomProp, value: string): void {
    this.custom.update(list => list.map((c, i) => (i === index ? { ...c, [key]: value } : c)));
  }

  protected removeCustom(index: number): void {
    this.custom.update(list => list.filter((_, i) => i !== index));
  }

  protected apply(): void {
    const r = this.result();
    this.commands.applyProperties(r.title, r.props);
    this.closed.emit();
  }
}
