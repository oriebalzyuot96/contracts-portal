import { IconName } from '../icon/icon.types';

export interface MenuItem<T extends string = string> {
  id: T;
  label: string;
  icon: IconName;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
}
