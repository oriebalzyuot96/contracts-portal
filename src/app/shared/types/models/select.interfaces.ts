export type SelectPrimitive = string | number | boolean | null;

export type SelectValue =
  | SelectPrimitive
  | SelectPrimitive[]
  | Record<string, SelectPrimitive | SelectPrimitive[] | null>
  | null;

export interface SelectOption {
  [key: string]: SelectPrimitive | SelectPrimitive[] | null | undefined;
}

export type SelectApiResponse = SelectOption[] | { data: SelectOption[] };

export type SelectEventPayload = SelectValue | SelectOption | SelectOption[] | null;
