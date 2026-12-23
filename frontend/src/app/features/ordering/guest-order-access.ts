// WEB08 / AA08: the access token of a guest order is returned once, at
// submission. It is kept for the browser session only, per order, and sent in
// X-Order-Access-Token to read that order again. Storage may be unavailable
// (private mode, blocked site data): the order stays confirmed either way.

const PREFIX = 'laprizza.orderAccess.';

export function saveGuestOrderToken(orderId: string, token: string): void {
  try {
    sessionStorage.setItem(PREFIX + orderId, token);
  } catch {
    // The acknowledgement is still shown from the submission response.
  }
}

export function guestOrderToken(orderId: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + orderId);
  } catch {
    return null;
  }
}
