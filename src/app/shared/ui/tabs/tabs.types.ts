import { IconName } from '../icon/icon.types';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon: IconName;
  count?: number;
}
