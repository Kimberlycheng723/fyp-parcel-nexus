export const clampPhotoPosition = value => Math.max(-1, Math.min(1, value));

export function moveProfilePhoto({ width, height, size, zoom, position, startPoints, points, zoomTo }) {
  const midpoint = values => values.length > 1
    ? { x: (values[0].x + values[1].x) / 2, y: (values[0].y + values[1].y) / 2 }
    : values[0];
  const distance = values => Math.hypot(values[1].x - values[0].x, values[1].y - values[0].y);
  const pinching = startPoints.length > 1 && points.length > 1;
  const scale = pinching && distance(startPoints) > 0 ? distance(points) / distance(startPoints) : 1;
  const nextZoom = Math.max(1, Math.min(3, zoomTo ?? zoom * scale));
  const start = midpoint(startPoints), end = midpoint(points);
  const shortest = Math.min(width, height);
  const nextPosition = {};
  // Keep the same image point under the moving fingers, including off-centre pinches.
  for (const [axis, dimension] of [['x', width], ['y', height]]) {
    const baseSize = dimension / shortest * size;
    const offset = position[axis] * (baseSize * zoom - size) / 2;
    const anchor = (start[axis] - size / 2 - offset) / zoom;
    const range = (baseSize * nextZoom - size) / 2;
    nextPosition[axis] = range > 0 ? clampPhotoPosition((end[axis] - size / 2 - anchor * nextZoom) / range) : 0;
  }
  return { zoom: nextZoom, position: nextPosition };
}

export function profilePhotoCrop(width, height, zoom, position) {
  const size = Math.min(width, height) / Math.max(1, Math.min(3, zoom));
  return {
    x: (width - size) * (1 - clampPhotoPosition(position.x)) / 2,
    y: (height - size) * (1 - clampPhotoPosition(position.y)) / 2,
    size,
  };
}
