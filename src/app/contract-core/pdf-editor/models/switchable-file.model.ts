/** A file of the open set as a host lists it in its own switcher. */
export interface SwitchableFile {
  name: string;
  current: boolean;
  open: () => void;
}
