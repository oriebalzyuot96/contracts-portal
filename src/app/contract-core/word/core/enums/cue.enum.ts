/** Short synthesized interface sounds, each tied to one kind of outcome. */
export enum Cue {
  /** A toggle or a choice. */
  Tick = 'tick',
  /** Something was added: a field, a comment, an object. */
  Pop = 'pop',
  /** Things lined up: align, distribute, group. */
  Snap = 'snap',
  /** The editor changed mode. */
  Switch = 'switch',
  /** Something was deleted or rejected. */
  Remove = 'remove',
  /** Saved, exported or signing complete. */
  Success = 'success',
  Error = 'error',
  /** A suggestion accepted. */
  Accept = 'accept',
  /** Advanced design: a dialog, panel or menu opened or closed. */
  Whoosh = 'whoosh',
  /** Advanced design: someone joined or left, or a lock was freed. */
  Notify = 'notify',
  /** Dictation or reading aloud started. */
  ListenStart = 'listen-start',
  /** Advanced design: dictation or reading aloud stopped. */
  ListenStop = 'listen-stop',
}

export enum SoundVolume {
  Low = 'low',
  Normal = 'normal',
  High = 'high',
}
