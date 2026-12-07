export interface TocAction {
  readonly id: string;
  readonly icon: string;
  readonly labelKey: string;
  readonly enabled: () => boolean;
  readonly run: () => void;
}
