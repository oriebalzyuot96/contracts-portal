/** Contextual form of an Arabic letter; the values are feature mask bits. */
export enum ArabicForm {
  None = 0,
  Isolated = 1,
  Final = 2,
  Medial = 4,
  Initial = 8,
}
