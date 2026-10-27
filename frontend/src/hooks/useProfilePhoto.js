import { useEffect, useState } from 'react';
import { apiDownload } from '../services/api.js';

// Share an authenticated download while several issue cards show the same person.
const photos = new Map();
export function useProfilePhoto(path, version, token) {
  const key = path && token ? JSON.stringify([token, path, version]) : '';
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    if (!key) return;
    let entry = photos.get(key), active = true;
    if (!entry) {
      entry = { users: 0, controller: new AbortController(), url: '' };
      entry.promise = apiDownload(path, { accessToken: token, signal: entry.controller.signal })
        .then(({ blob }) => { if (!entry.controller.signal.aborted) entry.url = URL.createObjectURL(blob); return entry.url; })
        .catch(() => '');
      photos.set(key, entry);
    }
    entry.users++;
    entry.promise.then(url => { if (active) setPhoto({ key, url }); });
    return () => {
      active = false;
      if (--entry.users === 0) { entry.controller.abort(); if (entry.url) URL.revokeObjectURL(entry.url); photos.delete(key); }
    };
  }, [key, path, token]);
  return photo?.key === key ? photo.url : '';
}
