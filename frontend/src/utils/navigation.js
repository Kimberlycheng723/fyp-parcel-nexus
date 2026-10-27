export function navigate(path) {
  const destination = new URL(path, window.location.href);
  const state = destination.pathname === '/parcels/new' && window.location.pathname !== '/parcels/new'
    ? { registrationReturnTo: window.location.pathname + window.location.search } : {};
  window.history.pushState(state, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function replaceNavigate(path) {
  window.history.replaceState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function getCurrentPath() {
  return window.location.pathname;
}

export function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}
