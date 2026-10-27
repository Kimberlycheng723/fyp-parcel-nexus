export function createKeyboardScanner({ minLength = 5, maxLength = 256, maxGapMs = 80 } = {}) {
  let buffer = '', lastKeyAt = 0, overflow = false;

  function reset() { buffer = ''; lastKeyAt = 0; overflow = false; }

  function read(event, now) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.repeat) {
      reset();
      return null;
    }
    if (now - lastKeyAt > maxGapMs) reset();
    if (event.key === 'Enter' || event.key === 'Tab') {
      const value = buffer.trim();
      const accepted = !overflow && value.length >= minLength;
      reset();
      return accepted ? value : null;
    }
    if (event.key.length !== 1) return null;
    lastKeyAt = now;
    if (!overflow) {
      if (buffer.length === maxLength) { buffer = ''; overflow = true; }
      else buffer += event.key;
    }
    return null;
  }

  return { read, reset };
}
