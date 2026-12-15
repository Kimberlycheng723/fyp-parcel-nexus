import { useSyncExternalStore } from 'react';

const PHONE_LAYOUT = '(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)';

function subscribe(onChange) {
  const media = window.matchMedia(PHONE_LAYOUT);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const matchesPhoneLayout = () => window.matchMedia(PHONE_LAYOUT).matches;

export function usePhoneLayout() {
  return useSyncExternalStore(subscribe, matchesPhoneLayout);
}
