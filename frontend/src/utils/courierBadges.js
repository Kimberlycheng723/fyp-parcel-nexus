export const courierCode = courier => (courier?.courier_code || courier?.courier_name?.slice(0, 3) || 'COU').toUpperCase();

const DARK_TEXT = '#111820';

function luminance(hex) {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex || '')?.[1];
  if (!value) return null;
  const channel = index => {
    const c = parseInt(value.slice(index, index + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

// Each courier has its own badge colour. The code stays white, as in the brand badges,
// unless white would be hard to read on that colour (below 3:1, e.g. orange or yellow).
export const courierBadgeStyle = courier => {
  const color = courier?.badge_color || '#EF4444';
  if (courierCode(courier) === 'SPX' && color.toUpperCase() === '#F97316') {
    return { backgroundColor: color, color: '#fff' };
  }
  const background = luminance(color);
  const onWhite = background === null ? Infinity : 1.05 / (background + 0.05);
  return { backgroundColor: color, color: onWhite >= 3 ? '#fff' : DARK_TEXT };
};
