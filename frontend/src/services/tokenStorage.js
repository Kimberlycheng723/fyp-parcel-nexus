const ACCESS_TOKEN_KEY = "parcel_nexus_access_token";
const TAB_SIGNED_OUT_KEY = 'parcel_nexus_tab_signed_out';

export function isTabSignedOut() {
  return Boolean(sessionStorage.getItem(TAB_SIGNED_OUT_KEY));
}

export function getAccessToken() {
  if (isTabSignedOut()) return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY) || sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setAccessToken(token, remember = true) {
  removeAccessToken();
  sessionStorage.removeItem(TAB_SIGNED_OUT_KEY);
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(ACCESS_TOKEN_KEY, token);
}

// Adopting a session in this tab must not sign out or rewrite another tab's session.
export function adoptTabAccessToken(token) {
  sessionStorage.removeItem(TAB_SIGNED_OUT_KEY);
  sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
}

export function signOutThisTab() {
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.setItem(TAB_SIGNED_OUT_KEY, 'true');
}

export function removeAccessToken() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
}
