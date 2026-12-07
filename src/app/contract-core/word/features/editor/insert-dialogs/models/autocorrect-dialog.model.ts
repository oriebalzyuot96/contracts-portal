import { AutoCorrectOptions } from '../../../../engine/autocorrect';

/** One switch of the dialog: the option it sets and the texts that name and explain it. */
export interface AutoCorrectRow {
  key: keyof AutoCorrectOptions;
  label: string;
  hint: string;
}
