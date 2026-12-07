export interface Step {
  apply(): void;
  undo(): void;
}
