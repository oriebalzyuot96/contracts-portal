/** off: no room; connecting: trying; live: in the room; unavailable: the server never answered, so editing stays single-user. */
export enum CollabStatus {
  Off = 'off',
  Connecting = 'connecting',
  Live = 'live',
  Unavailable = 'unavailable',
}
