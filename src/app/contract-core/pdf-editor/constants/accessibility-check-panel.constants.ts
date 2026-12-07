import { A11yFix } from '../enums/accessibility-check-a11y-fix.enum';
import { A11yRule } from '../enums/accessibility-check-a11y-rule.enum';
import { A11yTagBlock } from '../enums/accessibility-check-a11y-tag-block.enum';
import { A11yTagFailure } from '../enums/accessibility-check-a11y-tag-failure.enum';

/** The name of each rule, as a heading of its findings and in the list of passed rules. */
export const A11Y_RULE_KEYS: Readonly<Record<A11yRule, string>> = {
  [A11yRule.DocumentTitle]: 'PDF_EDITOR_A11Y_RULE_TITLE',
  [A11yRule.TitleDisplayed]: 'PDF_EDITOR_A11Y_RULE_TITLE_SHOWN',
  [A11yRule.DocumentLanguage]: 'PDF_EDITOR_A11Y_RULE_LANGUAGE',
  [A11yRule.Tagged]: 'PDF_EDITOR_A11Y_RULE_TAGGED',
  [A11yRule.UntaggedPages]: 'PDF_EDITOR_A11Y_RULE_UNTAGGED_PAGES',
  [A11yRule.ImageDescription]: 'PDF_EDITOR_A11Y_RULE_IMAGES',
  [A11yRule.TableHeaders]: 'PDF_EDITOR_A11Y_RULE_TABLES',
  [A11yRule.HeadingOrder]: 'PDF_EDITOR_A11Y_RULE_HEADINGS',
  [A11yRule.FieldLabel]: 'PDF_EDITOR_A11Y_RULE_FIELDS',
  [A11yRule.SignatureDescription]: 'PDF_EDITOR_A11Y_RULE_SIGNATURES',
  [A11yRule.TabOrder]: 'PDF_EDITOR_A11Y_RULE_TAB_ORDER',
  [A11yRule.PageText]: 'PDF_EDITOR_A11Y_RULE_PAGE_TEXT',
  [A11yRule.Bookmarks]: 'PDF_EDITOR_A11Y_RULE_BOOKMARKS',
};

/** What a finding of each rule means for a reader, in plain language. */
export const A11Y_FINDING_KEYS: Readonly<Record<A11yRule, string>> = {
  [A11yRule.DocumentTitle]: 'PDF_EDITOR_A11Y_FINDING_TITLE',
  [A11yRule.TitleDisplayed]: 'PDF_EDITOR_A11Y_FINDING_TITLE_SHOWN',
  [A11yRule.DocumentLanguage]: 'PDF_EDITOR_A11Y_FINDING_LANGUAGE',
  [A11yRule.Tagged]: 'PDF_EDITOR_A11Y_FINDING_TAGGED',
  [A11yRule.UntaggedPages]: 'PDF_EDITOR_A11Y_FINDING_UNTAGGED_PAGE',
  [A11yRule.ImageDescription]: 'PDF_EDITOR_A11Y_FINDING_IMAGES',
  [A11yRule.TableHeaders]: 'PDF_EDITOR_A11Y_FINDING_TABLES',
  [A11yRule.HeadingOrder]: 'PDF_EDITOR_A11Y_FINDING_HEADINGS',
  [A11yRule.FieldLabel]: 'PDF_EDITOR_A11Y_FINDING_FIELD',
  [A11yRule.SignatureDescription]: 'PDF_EDITOR_A11Y_FINDING_SIGNATURE',
  [A11yRule.TabOrder]: 'PDF_EDITOR_A11Y_FINDING_TAB_ORDER',
  [A11yRule.PageText]: 'PDF_EDITOR_A11Y_FINDING_PAGE_TEXT',
  [A11yRule.Bookmarks]: 'PDF_EDITOR_A11Y_FINDING_BOOKMARKS',
};

/** The label of each quick fix. */
export const A11Y_FIX_KEYS: Readonly<Record<A11yFix, string>> = {
  [A11yFix.SetTitle]: 'PDF_EDITOR_A11Y_FIX_TITLE',
  [A11yFix.ShowTitle]: 'PDF_EDITOR_A11Y_FIX_SHOW_TITLE',
  [A11yFix.SetLanguage]: 'PDF_EDITOR_A11Y_FIX_LANGUAGE',
  [A11yFix.TagDocument]: 'PDF_EDITOR_A11Y_FIX_TAG',
  [A11yFix.FieldLabel]: 'PDF_EDITOR_A11Y_FIX_FIELD',
  [A11yFix.SignatureDescription]: 'PDF_EDITOR_A11Y_FIX_SIGNATURE',
  [A11yFix.ImageDescription]: 'PDF_EDITOR_A11Y_FIX_IMAGE',
  [A11yFix.TabOrder]: 'PDF_EDITOR_A11Y_FIX_TAB_ORDER',
  [A11yFix.MarkDecoration]: 'PDF_EDITOR_A11Y_FIX_DECORATION',
};

/** How each safe fix reads in the "Fix all safe items" confirmation. */
export const A11Y_SAFE_FIX_KEYS: Readonly<Partial<Record<A11yFix, string>>> = {
  [A11yFix.SetLanguage]: 'PDF_EDITOR_A11Y_FIX_ALL_ITEM_LANGUAGE',
  [A11yFix.ShowTitle]: 'PDF_EDITOR_A11Y_FIX_ALL_ITEM_SHOW_TITLE',
  [A11yFix.TagDocument]: 'PDF_EDITOR_A11Y_FIX_ALL_ITEM_TAG',
};

/** Why the document cannot be tagged here. */
export const A11Y_TAG_BLOCK_KEYS: Readonly<Record<A11yTagBlock, string>> = {
  [A11yTagBlock.Signed]: 'PDF_EDITOR_A11Y_TAG_BLOCKED_SIGNED',
  [A11yTagBlock.Encrypted]: 'PDF_EDITOR_A11Y_TAG_BLOCKED_ENCRYPTED',
  [A11yTagBlock.ViewOnly]: 'PDF_EDITOR_A11Y_TAG_BLOCKED_VIEW_ONLY',
};

/** Why tagging did not go through. */
export const A11Y_TAG_FAILURE_KEYS: Readonly<Record<A11yTagFailure, string>> = {
  [A11yTagFailure.Signed]: 'PDF_EDITOR_A11Y_TAG_BLOCKED_SIGNED',
  [A11yTagFailure.Encrypted]: 'PDF_EDITOR_A11Y_TAG_BLOCKED_ENCRYPTED',
  [A11yTagFailure.AlreadyTagged]: 'PDF_EDITOR_A11Y_TAG_FAILED_TAGGED',
  [A11yTagFailure.TooLarge]: 'PDF_EDITOR_A11Y_TAG_FAILED_TOO_LARGE',
  [A11yTagFailure.Failed]: 'PDF_EDITOR_A11Y_TAG_FAILED',
};
