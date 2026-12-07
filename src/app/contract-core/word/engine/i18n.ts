let translator = (key: string, _params?: Record<string, unknown>) => key;

export function setTranslator(fn: (key: string, params?: Record<string, unknown>) => string) {
  translator = fn;
}

export const t = (key: string, params?: Record<string, unknown>) => translator(key, params);
