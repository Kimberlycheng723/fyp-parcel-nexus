export function residentAvatarInitial(email) {
  const localPart = typeof email === 'string' ? email.trim().split('@', 1)[0] : '';
  return (localPart.match(/\p{L}/u)?.[0].toUpperCase() || 'R');
}
