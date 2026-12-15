const PAGE_TITLES = {
  '/dashboard': 'Dashboard', '/parcels': 'Parcels',
  '/parcels/new': 'Register New Parcel', '/parcel-rooms': 'System Configuration', '/settings': 'System Configuration', '/parcel-lens': 'Parcel Lens',
  '/accounts': 'Accounts', '/audit-logs': 'Audit Trail', '/profile': 'Profile', '/notifications': 'Notifications',
  '/chatbot': 'AI Chatbot', '/issues': 'Issues', '/issues/new': 'Report an Issue',
  '/verify-collection': 'Collection Verification', '/parcel-collection': 'Parcel Collection'
};

export function workspacePageTitle(path, role) {
  if (path === '/issues' && role === 'RESIDENT') return 'My Issues';
  return PAGE_TITLES[path] || (/^\/issues\/[0-9a-f-]{36}$/i.test(path) ? 'Issue Details' : 'Dashboard');
}
