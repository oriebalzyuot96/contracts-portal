import { RibbonTab } from '../../enums/ribbon-tab.enum';
import { RIBBON_GROUP_LABELS } from '../../constants/text-toolbar.constants';
import type { RibbonTool } from '../../models/text-toolbar-ribbon-tool.model';
import type { RibbonState } from '../../models/text-toolbar-ribbon-state.model';
import type { RibbonGroupView } from '../../models/text-toolbar-ribbon-group-view.model';
import type { ToolSize } from '../../models/text-toolbar-tool-size.model';
import type { RibbonFit } from '../../models/text-toolbar-ribbon-fit.model';
/**
 * The tools of each tab, grouped by what a contract author is doing. Text: undo, find and what
 * goes into the text. Insert: pictures, tables and shapes, links and notes, stamps and redaction.
 * Draw: the pen. Review: the document check, word count, find and dictation. Page: new pages, the
 * page pictures, link and bookmark editing.
 */
export function ribbonTools(s: RibbonState): Record<RibbonTab, RibbonTool[]> {
  const f = s.features;
  const when = (on: boolean | undefined, ...tools: RibbonTool[]): RibbonTool[] => (on ? tools : []);

  const undo: RibbonTool[] = [
    {
      id: 'undo',
      group: 'history',
      testId: 'pdf-text-undo',
      icon: 'undo',
      label: 'PDF_EDITOR_UNDO',
      hint: 'PDF_EDITOR_UNDO',
      keys: ' (Ctrl+Z)',
      disabled: !s.canUndo,
      iconOnly: true,
    },
    {
      id: 'redo',
      group: 'history',
      testId: 'pdf-text-redo',
      icon: 'redo',
      label: 'PDF_EDITOR_REDO',
      hint: 'PDF_EDITOR_REDO',
      keys: ' (Ctrl+Y)',
      disabled: !s.canRedo,
      iconOnly: true,
    },
  ];
  const find = when(f.findReplace, {
    id: 'find',
    group: 'find',
    testId: 'pdf-text-find',
    icon: 'find_replace',
    label: 'PDF_EDITOR_FIND_REPLACE_SHORT',
    hint: 'PDF_EDITOR_FIND_REPLACE',
    keys: ' (Ctrl+H)',
    disabled: false,
    pressed: s.findOpen,
  });
  const insertText = [
    ...when(f.insertDate, {
      id: 'date',
      group: 'insertText',
      testId: 'pdf-text-date',
      icon: 'today',
      label: 'PDF_EDITOR_INSERT_DATE',
      hint: 'PDF_EDITOR_INSERT_DATE_HINT',
      disabled: !s.textBox,
      keepCaret: true,
    }),
    ...when(f.symbols, {
      id: 'symbols',
      group: 'insertText',
      testId: 'pdf-text-symbols',
      icon: 'emoji_symbols',
      label: 'PDF_EDITOR_SYMBOLS',
      hint: 'PDF_EDITOR_SYMBOLS',
      menu: 'symbols',
      disabled: !s.textBox,
      keepCaret: true,
    }),
    ...when(f.symbols, {
      id: 'emoji',
      group: 'insertText',
      testId: 'pdf-text-emoji',
      icon: 'mood',
      label: 'PDF_EDITOR_EMOJI',
      hint: 'PDF_EDITOR_EMOJI_HINT',
      disabled: !s.textBox,
      keepCaret: true,
      pressed: s.emojiOpen,
    }),
  ];

  const objects = [
    ...when(f.insertImages, {
      id: 'image',
      group: 'objects',
      testId: 'pdf-insert-image',
      icon: 'image',
      label: 'PDF_EDITOR_INSERT_IMAGE',
      hint: 'PDF_EDITOR_INSERT_IMAGE_HINT',
      file: true,
      disabled: false,
    }),
    ...when(f.insertTables, {
      id: 'table',
      group: 'objects',
      testId: 'pdf-insert-table',
      icon: 'table_chart',
      label: 'PDF_EDITOR_INSERT_TABLE',
      hint: 'PDF_EDITOR_INSERT_TABLE',
      menu: 'table',
      disabled: false,
    }),
    ...when(f.insertShapes, {
      id: 'shape',
      group: 'objects',
      testId: 'pdf-insert-shape',
      icon: 'category',
      label: 'PDF_EDITOR_INSERT_SHAPE',
      hint: 'PDF_EDITOR_INSERT_SHAPE',
      menu: 'shape',
      disabled: false,
    }),
    ...when(f.insertCharts, {
      id: 'chart',
      group: 'objects',
      testId: 'pdf-insert-chart',
      icon: 'add_chart',
      label: 'PDF_EDITOR_CHART',
      hint: 'PDF_EDITOR_CHART_HINT',
      disabled: false,
    }),
  ];
  const links = [
    ...when(f.links, {
      id: 'link',
      group: 'links',
      testId: 'pdf-markup-link',
      icon: 'link',
      label: 'PDF_EDITOR_LINK',
      hint: 'PDF_EDITOR_LINK_HINT',
      menu: 'link',
      disabled: false,
    }),
    ...when(f.annotations, {
      id: 'note',
      group: 'links',
      testId: 'pdf-markup-note',
      icon: 'sticky_note_2',
      label: 'PDF_EDITOR_NOTE',
      hint: 'PDF_EDITOR_NOTE_HINT',
      menu: 'note',
      disabled: false,
    }),
  ];
  const marks = [
    ...when(f.stamps, {
      id: 'stamp',
      group: 'marks',
      testId: 'pdf-markup-stamp',
      icon: 'approval',
      label: 'PDF_EDITOR_STAMP',
      hint: 'PDF_EDITOR_STAMP_HINT',
      menu: 'stamp',
      disabled: false,
    }),
    ...when(f.redaction, {
      id: 'redact',
      group: 'marks',
      testId: 'pdf-markup-redact',
      icon: 'format_strikethrough',
      label: 'PDF_EDITOR_REDACT',
      hint: 'PDF_EDITOR_REDACT_HINT',
      disabled: false,
    }),
  ];

  const ink = when(f.annotations, {
    id: 'ink',
    group: 'ink',
    testId: 'pdf-markup-pen',
    icon: s.inkHighlighter ? 'border_color' : 'draw',
    label: 'PDF_EDITOR_INK',
    hint: 'PDF_EDITOR_INK_HINT',
    menu: 'ink',
    disabled: false,
    pressed: s.inkOn,
  });

  const proofing = [
    ...when(f.textCheck, {
      id: 'check',
      group: 'proofing',
      testId: 'pdf-text-check',
      icon: 'spellcheck',
      label: 'PDF_EDITOR_CHECK',
      hint: 'PDF_EDITOR_CHECK_HINT',
      disabled: false,
      pressed: s.checkOpen,
      badge: s.issues || undefined,
    }),
    ...when(f.wordCount, {
      id: 'wordCount',
      group: 'proofing',
      testId: 'pdf-text-word-count',
      icon: 'numbers',
      label: 'PDF_EDITOR_WORD_COUNT',
      hint: 'PDF_EDITOR_WORD_COUNT',
      menu: 'wordCount',
      disabled: false,
    }),
  ];
  const writing = [
    ...when(f.autocomplete, {
      id: 'suggest',
      group: 'writing',
      testId: 'pdf-text-suggest',
      icon: 'auto_awesome',
      label: 'PDF_EDITOR_SUGGEST_WORDS',
      hint: 'PDF_EDITOR_SUGGEST_WORDS_HINT',
      disabled: false,
      pressed: s.suggestWords,
    }),
    ...when(f.editText, {
      id: 'clause',
      group: 'writing',
      testId: 'pdf-text-clause',
      icon: 'gavel',
      label: 'PDF_EDITOR_CLAUSE_STYLE',
      hint: 'PDF_EDITOR_CLAUSE_STYLE_HINT',
      menu: 'clause',
      disabled: !s.textBox,
    }),
    ...when(
      f.editText,
      {
        id: 'mergeLines',
        group: 'writing',
        testId: 'pdf-text-merge-lines',
        icon: 'vertical_align_center',
        label: 'PDF_EDITOR_MERGE_LINES',
        hint: 'PDF_EDITOR_MERGE_LINES_HINT',
        disabled: !s.textBox,
        keepCaret: true,
      },
      {
        id: 'splitHere',
        group: 'writing',
        testId: 'pdf-text-split-here',
        icon: 'call_split',
        label: 'PDF_EDITOR_SPLIT_HERE',
        hint: 'PDF_EDITOR_SPLIT_HERE_HINT',
        disabled: !s.textBox,
        keepCaret: true,
      }
    ),
  ];
  const voice = when(
    f.dictation,
    {
      id: 'dictate',
      group: 'voice',
      testId: 'pdf-text-dictate',
      icon: s.listening ? 'mic' : 'mic_none',
      label: s.listening ? 'PDF_EDITOR_DICTATE_STOP' : 'PDF_EDITOR_DICTATE',
      hint: s.dictationSupported ? 'PDF_EDITOR_DICTATE_HINT' : 'PDF_EDITOR_DICTATE_UNSUPPORTED',
      disabled: !s.dictationSupported || (!s.hasBox && !s.listening),
      pressed: s.listening,
      live: s.listening,
    },
    {
      id: 'dictateLang',
      group: 'voice',
      testId: 'pdf-text-dictate-lang',
      icon: 'translate',
      label: 'PDF_EDITOR_DICTATE_LANG',
      hint: 'PDF_EDITOR_DICTATE_LANG',
      menu: 'dictateLang',
      disabled: !s.dictationSupported || !s.hasBox || s.listening,
      iconOnly: true,
    }
  );

  const pages = when(f.blankPage, {
    id: 'newPage',
    group: 'pages',
    testId: 'pdf-text-new-page',
    icon: 'note_add',
    label: 'PDF_EDITOR_TEXT_NEW_PAGE',
    hint: 'PDF_EDITOR_TEXT_NEW_PAGE_HINT',
    disabled: s.applying,
  });
  const pageContent = when(f.editPageImages && s.panels, {
    id: 'pageImages',
    group: 'pageContent',
    testId: 'pdf-edit-page-images',
    icon: 'photo_library',
    label: 'PDF_EDITOR_PAGE_IMAGES',
    hint: 'PDF_EDITOR_PAGE_IMAGES_HINT',
    disabled: false,
    pressed: s.pageImagesOpen,
  });
  const navigation = [
    ...when(s.panels && f.editLinks, {
      id: 'editLinks',
      group: 'navigation',
      testId: 'pdf-link-edit-open',
      icon: 'edit',
      label: 'PDF_EDITOR_LINK_EDIT_OPEN',
      hint: 'PDF_EDITOR_LINK_EDIT_OPEN',
      disabled: false,
    }),
    ...when(s.panels && f.editBookmarks, {
      id: 'bookmarks',
      group: 'navigation',
      testId: 'pdf-bookmarks-edit-open',
      icon: 'bookmarks',
      label: 'PDF_EDITOR_BOOKMARKS_EDIT_OPEN',
      hint: 'PDF_EDITOR_BOOKMARKS_EDIT_OPEN',
      disabled: false,
    }),
  ];

  return {
    [RibbonTab.Text]: [...undo, ...find, ...insertText],
    [RibbonTab.Insert]: [...objects, ...links, ...marks],
    [RibbonTab.Draw]: ink,
    [RibbonTab.Review]: [...proofing, ...writing, ...find, ...voice],
    [RibbonTab.Page]: [...pages, ...pageContent, ...navigation],
  };
}
export function groupTools(tools: readonly RibbonTool[]): RibbonGroupView[] {
  const groups: RibbonGroupView[] = [];
  tools.forEach((tool, index) => {
    let group = groups.find(g => g.id === tool.group);
    if (!group) {
      group = { id: tool.group, label: RIBBON_GROUP_LABELS[tool.group], tools: [] };
      groups.push(group);
    }
    group.tools.push({ tool, index });
  });
  return groups;
}

/**
 * Fits a tab's tools in one row: with labels when they all fit, as icons when only that fits,
 * otherwise as many icons as leave room for the More button.
 */
export function fitTools(
  sizes: readonly ToolSize[],
  available: number,
  moreWidth: number,
  gap: number
): RibbonFit {
  const gaps = Math.max(0, sizes.length - 1) * gap;
  const full = sizes.reduce((sum, s) => sum + s.icon + s.label, 0) + gaps;
  if (full <= available) return { labels: true, visible: sizes.length };
  const icons = sizes.reduce((sum, s) => sum + s.icon, 0) + gaps;
  if (icons <= available) return { labels: false, visible: sizes.length };
  let used = moreWidth;
  let visible = 0;
  for (const size of sizes) {
    const next = used + size.icon + gap;
    if (next > available) break;
    used = next;
    visible++;
  }
  return { labels: false, visible };
}

/** Alt+1 to Alt+5 pick a tab by position; the physical key, so Arabic layouts work too. */
export function tabFromKey(event: KeyboardEvent, tabs: readonly RibbonTab[]): RibbonTab | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const match = /^Digit([1-9])$/.exec(event.code);
  if (!match) return null;
  return tabs[Number(match[1]) - 1] ?? null;
}
