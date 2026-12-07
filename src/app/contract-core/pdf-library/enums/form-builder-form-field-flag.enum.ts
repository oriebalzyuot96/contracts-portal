/** Field flags (/Ff, ISO 32000-1 tables 221, 226, 228, 230); bit n is 1 << (n - 1). */
export enum FormFieldFlag {
  ReadOnly = 1 << 0,
  Required = 1 << 1,
  Multiline = 1 << 12,
  Password = 1 << 13,
  NoToggleToOff = 1 << 14,
  Radio = 1 << 15,
  Combo = 1 << 17,
  Edit = 1 << 18,
  MultiSelect = 1 << 21,
  DoNotSpellCheck = 1 << 22,
  DoNotScroll = 1 << 23,
  Comb = 1 << 24,
}
