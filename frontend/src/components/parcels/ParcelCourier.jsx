import { Truck } from 'lucide-react';
import { courierBadgeStyle } from '../../utils/courierBadges.js';

export function ParcelCourier({ courier, badge = 'brand', badgeOnly = false }) {
  const name = courier?.courier_name || 'Unknown courier';
  const code = (courier?.courier_code || courier?.short_name || courier?.courier_name?.slice(0, 3) || 'COU').toUpperCase();

  return <span className="parcel-courier-identity" title={badgeOnly ? name : undefined} aria-label={badgeOnly ? name : undefined} role={badgeOnly ? 'img' : undefined}>
    {badge === 'brand' && <span className="parcel-courier-badge" style={courierBadgeStyle(courier)} aria-hidden="true">{code}</span>}
    {badge === 'generic' && <span className="parcel-courier-badge is-generic" aria-hidden="true"><Truck size={16} /></span>}
    {!badgeOnly && <span className="parcel-courier-name" title={name}>{name}</span>}
  </span>;
}
