export interface IPermissionNode {
  isDisabled: boolean;
  id: number;
  key: string;
  translationKey: string;
  isSelected: boolean;
  children?: IPermissionNode[];
  nodeType?: 'group' | 'page' | 'action';
  pageId?: number; // for page and action nodes
  actionId?: number; // for action nodes
}

export interface IPermissionsGroupDto {
  groupName: string;
  pages: IPermissionsPageDto[];
}

export interface IPermissionAction {
  code: number;
  name: string;
}

export interface IPermissionsPageDto {
  id: number;
  name: string;
  actions: IPermissionAction[];
}

export interface IRolePermissionsPayloadItem {
  pageId: number;
  actions: number[];
}

export interface IUserPagePermission {
  pageKey: string | number;
  actions: (string | number)[];
  [key: string]: unknown;
}
