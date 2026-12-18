import {
  deleteBrowserPushSubscription,
  getBrowserPushPublicKey,
  resumeBrowserPushSubscription,
  saveBrowserPushSubscription
} from "./api.js";
import { getAccessToken } from './tokenStorage.js';

const SERVICE_WORKER_PATH = "/parcel-nexus-sw.js";
const PUSH_STATE_CACHE = 'parcel-nexus-push-state';
const PUSH_BLOCK_KEY = '/__parcel_nexus_push_blocked__';

async function setLocalPushBlocked(blocked) {
  if (!('caches' in window)) return;
  const cache = await caches.open(PUSH_STATE_CACHE);
  if (blocked) await cache.put(PUSH_BLOCK_KEY, new Response('signed-out'));
  else await cache.delete(PUSH_BLOCK_KEY);
}

export async function stopLocalBrowserPush({ unsubscribe = false } = {}) {
  await setLocalPushBlocked(true).catch(() => {});
  if (!isBrowserPushSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const notifications = await registration?.getNotifications() || [];
  notifications.forEach(notification => notification.close());
  if (unsubscribe) {
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  }
}

function urlBase64ToUint8Array(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);

  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function isBrowserPushSupported() {
  return Boolean(
    window.isSecureContext
    && "serviceWorker" in navigator
    && "PushManager" in window
    && "Notification" in window
  );
}

async function getServiceWorkerRegistration() {
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH, {
    scope: "/"
  });

  await navigator.serviceWorker.ready;
  return registration;
}

export function browserPushUnavailableReason() {
  if (!window.isSecureContext) {
    return "Browser Push needs a secure HTTPS connection. Open Parcel Nexus using its HTTPS address.";
  }

  if (!isBrowserPushSupported()) {
    const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isHomeScreen = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    return isAppleMobile && !isHomeScreen
        ? "Open Parcel Nexus from its Home Screen icon, not in a browser tab. Browser Push requires iOS or iPadOS 16.4 or later."
        : isAppleMobile
          ? "Browser Push is not available in this Home Screen app. Check that your iPhone or iPad is running iOS or iPadOS 16.4 or later."
          : "This browser does not support Browser Push. Try another browser on this device.";
  }
  return '';
}

export async function enableBrowserPushForCurrentBrowser() {
  const unavailable = browserPushUnavailableReason();
  if (unavailable) throw new Error(unavailable);

  // Ask while the browser still recognizes the user's click as a gesture.
  const permission = Notification.permission === "default"
    ? await Notification.requestPermission()
    : Notification.permission;

  if (permission !== "granted") {
    throw new Error("Allow notifications for Parcel Nexus in your browser or device settings, then try again.");
  }

  const configuration = await getBrowserPushPublicKey();
  if (!configuration.configured || !configuration.public_key) {
    throw new Error("Browser Push is not configured on the server.");
  }

  const registration = await getServiceWorkerRegistration();
  let subscription = await registration.pushManager.getSubscription();
  const applicationServerKey = urlBase64ToUint8Array(configuration.public_key);
  const existingKey = subscription?.options?.applicationServerKey;
  if (existingKey) {
    const bytes = new Uint8Array(existingKey);
    if (bytes.length !== applicationServerKey.length || bytes.some((byte, index) => byte !== applicationServerKey[index])) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey
    });
  }

  await saveBrowserPushSubscription(subscription.toJSON());
  await setLocalPushBlocked(false).catch(() => {});
  return subscription;
}

export async function disableBrowserPushForCurrentBrowser() {
  if (!isBrowserPushSupported()) {
    return;
  }

  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();

  if (!subscription) {
    return;
  }

  await deleteBrowserPushSubscription(subscription.endpoint);
  await setLocalPushBlocked(true).catch(() => {});
  await subscription.unsubscribe();
}

// Runs when an account opens Parcel Nexus. Re-links this browser's push to the current sign-in
// if this account turned push on here; a subscription left by another account is removed.
// Returns "on", "off" or "unsupported" for this browser.
export async function resumeBrowserPushForCurrentBrowser() {
  const token = getAccessToken();
  if (!token) return 'off';
  if (!isBrowserPushSupported()) {
    return "unsupported";
  }

  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();

  if (!subscription || Notification.permission !== "granted") {
    return "off";
  }

  const result = await resumeBrowserPushSubscription(subscription.endpoint);
  if (getAccessToken() !== token) return 'off';

  if (!result?.resumed) {
    await setLocalPushBlocked(true).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
    return "off";
  }

  await setLocalPushBlocked(false).catch(() => {});
  return "on";
}
