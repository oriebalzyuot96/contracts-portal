import { CompletionIndex, CONTRACT_PHRASES } from '../../../engine/completion';

/** The index of the contract phrases and the dictionary, rebuilt only when the dictionary is a new list. */
export class FixedCompletions {
  private vocabulary: readonly string[] | null = null;
  private built: CompletionIndex | null = null;

  index(vocabulary: readonly string[]): CompletionIndex {
    if (!this.built || this.vocabulary !== vocabulary) {
      this.vocabulary = vocabulary;
      this.built = new CompletionIndex({ phrases: CONTRACT_PHRASES, dictionary: vocabulary });
    }
    return this.built;
  }
}
