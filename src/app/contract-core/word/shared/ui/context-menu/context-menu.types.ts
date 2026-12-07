import { IconNameRef } from '../icon/icon-name.enum';

export enum MenuItemKind {
  Item = 'item',
  /** A separator line. */
  Sep = 'sep',
  /** A small heading over the items after it. */
  Heading = 'heading',
  /** A row of icon-only items (its children), named by their labels. */
  Icons = 'icons',
  /** A wrapping row of colour chips (its children), such as recipients. */
  Chips = 'chips',
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconNameRef;
  kbd?: string;
  disabled?: boolean;
  danger?: boolean;
  testId?: string;
  kind?: MenuItemKind;
  /** Items of an icon row or a chip row. */
  children?: MenuItem[];
  /** Dot colour of a chip. */
  color?: string;
  /** The chip that matches the current state. */
  current?: boolean;
  /** Items of a submenu that opens beside this item. */
  submenu?: MenuItem[];
  /** Columns of an icon row; six when unset. */
  columns?: number;
  /** A choice that is on now, such as the current text wrapping; shown with a check mark. */
  checked?: boolean;
}

/** A menu item placed in the tree the menu renders, keyed by its path of indices ("2.0"). */
export interface MenuNode {
  item: MenuItem;
  key: string;
  depth: number;
  sub: MenuNode[] | null;
}

/** An open menu: where it opened, its items, and the page point it refers to. */
export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
  page: number;
  ptX: number;
  ptY: number;
}
