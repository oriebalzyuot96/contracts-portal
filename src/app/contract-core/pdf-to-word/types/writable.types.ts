/** The same shape with its readonly marks taken off, for a value being built. */
export type Writable<T> = { -readonly [K in keyof T]: T[K] };
