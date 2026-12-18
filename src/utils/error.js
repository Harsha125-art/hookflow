
export class PermanentDeliveryError extends Error {
  constructor(message) {
    super(message);
    this.name = "PermanentDeliveryError";
  }
}
