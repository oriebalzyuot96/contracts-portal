/** How a file button looks: a drop area, an icon button, or a regular button. */
export enum FileButtonLook {
  Area = 'area',
  Icon = 'icon',
  Button = 'button',
}
export type FileButtonLookRef = FileButtonLook | `${FileButtonLook}`;
