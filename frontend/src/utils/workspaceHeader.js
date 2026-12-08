const PAGE_TITLES = {
  '/dashboard': 'Dashboard', '/parcels': 'Parcels',
  '/parcels/new': 'Register New Parcel', '/parcel-rooms': 'System Configuration', '/settings': 'System Configuration', '/parcel-lens': 'Parcel Lens',
  '/accounts': 'Accounts', '/audit-logs': 'Audit Trail', '/profile': 'Profile', '/notifications': 'Notifications',
  '/chatbot': 'AI Chatbot', '/issues': 'Issues', '/issues/new': 'Report an issue',
  '/verify-collection': 'Collection Verification', '/parcel-collection': 'Parcel Collection'
};

export function workspacePageTitle(path, role) {
  if (path === '/issues' && role === 'RESIDENT') return 'My Issues';
  return PAGE_TITLES[path] || (/^\/issues\/[0-9a-f-]{36}$/i.test(path) ? 'Issue Details' : 'Dashboard');
}

export function workspaceSearchConfig(role) {
  if (role === 'RESIDENT') return { path: '/dashboard', placeholder: 'Search your parcels', label: 'Search your parcels' };
  if (role === 'SUPER_ADMIN') return { path: '/accounts', placeholder: 'Search accounts', label: 'Search accounts' };
  if (['ADMIN', 'GUARD'].includes(role)) return { path: '/parcels', placeholder: 'Search parcels, couriers, units', label: 'Search parcels' };
  return null;
}
