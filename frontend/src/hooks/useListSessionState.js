import { useEffect, useState } from 'react';

const PREFIX = 'parcel_nexus_list:';

function read(key) {
  try { return JSON.parse(sessionStorage.getItem(key))?.value; } catch { return undefined; }
}

export function useListSessionState(owner, field, initial, fromUrl) {
  const key = owner ? PREFIX + owner + ':' + field : null;
  const [value, setValue] = useState(() => {
    const explicit = fromUrl?.();
    if (explicit !== undefined) return explicit;
    const saved = key ? read(key) : undefined;
    return saved !== undefined ? saved : typeof initial === 'function' ? initial() : initial;
  });
  useEffect(() => {
    if (!key) return;
    try { sessionStorage.setItem(key, JSON.stringify({ value })); } catch { /* storage unavailable */ }
  }, [key, value]);
  return [value, setValue];
}

export function clearListSession() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  } catch { /* storage unavailable */ }
}
