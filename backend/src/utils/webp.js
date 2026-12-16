export function webpDimensions(buffer) {
  if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'RIFF'
    || buffer.toString('ascii', 8, 12) !== 'WEBP' || buffer.readUInt32LE(4) !== buffer.length - 8) return null;

  let frame, canvas, offset = 12;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const next = start + size + (size % 2);
    if (next > buffer.length) return null;
    if (type === 'VP8X') {
      if (offset !== 12 || size !== 10 || (buffer[start] & 2)) return null;
      canvas = { width: 1 + buffer.readUIntLE(start + 4, 3), height: 1 + buffer.readUIntLE(start + 7, 3) };
    } else if (type === 'VP8 ' || type === 'VP8L') {
      if (frame) return null;
      if (type === 'VP8 ') {
        if (size <= 10 || (buffer[start] & 1) || buffer.readUIntBE(start + 3, 3) !== 0x9d012a) return null;
        frame = { width: buffer.readUInt16LE(start + 6) & 0x3fff, height: buffer.readUInt16LE(start + 8) & 0x3fff };
      } else {
        if (size <= 5 || buffer[start] !== 0x2f) return null;
        const bits = buffer.readUInt32LE(start + 1);
        if (bits >>> 29) return null;
        frame = { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
      }
    } else if (type === 'ANIM' || type === 'ANMF') return null;
    offset = next;
  }
  if (offset !== buffer.length || !frame?.width || !frame.height) return null;
  if (canvas && (canvas.width !== frame.width || canvas.height !== frame.height)) return null;
  return frame;
}
