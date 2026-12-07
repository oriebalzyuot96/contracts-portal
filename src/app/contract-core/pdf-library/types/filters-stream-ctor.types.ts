export type StreamCtor = new (format: 'deflate') => TransformStream<Uint8Array, Uint8Array>;
