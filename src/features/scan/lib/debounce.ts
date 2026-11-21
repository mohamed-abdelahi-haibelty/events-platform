/** A few missed frames while the card is still in view should not count as removal. */
const CLEAR_FRAMES = 4;

export function createScanDebounce() {
  let last: string | null = null;
  let clear = 0;
  return (token: string | null) => {
    if (token === null) {
      if (++clear >= CLEAR_FRAMES) last = null;
      return false;
    }
    clear = 0;
    if (token === last) return false;
    last = token;
    return true;
  };
}
