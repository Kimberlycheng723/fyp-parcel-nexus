export const courierCode = courier => (courier?.courier_code || courier?.courier_name?.slice(0, 3) || 'COU').toUpperCase();

export const courierBadgeStyle = courier => {
  const color = courier?.badge_color || '#EF4444';
  return { backgroundColor: color, color: color.toUpperCase() === '#F4B400' ? '#111820' : '#fff' };
};
