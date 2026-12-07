
/** Field names the app generates (a GUID), which mean nothing to a person. */
const GENERATED_FIELD_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isGeneratedFieldName(name: string): boolean {
  return GENERATED_FIELD_NAME.test(name.trim());
}