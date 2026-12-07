/** The text does not fit a QR symbol of the requested error correction level and version range. */
export class QrCapacityError extends Error {
  constructor(
    message: string,
    readonly payloadBytes: number,
    readonly capacityBytes: number
  ) {
    super(`${message} (${payloadBytes} bytes, room for ${capacityBytes})`);
    this.name = 'QrCapacityError';
  }
}

/** An option given to the QR encoder or drawer is out of range or not a usable number. */
export class QrOptionsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QrOptionsError';
  }
}
