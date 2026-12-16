import {
  deleteBrowserPushSubscription,
  getBrowserPushPublicKey,
  saveBrowserPushSubscription
} from "./api.js";

const SERVICE_WORKER_PATH = "/parcel-nexus-sw.js";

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

export async function enableBrowserPushForCurrentBrowser() {
  if (!window.isSecureContext) {
    throw new Error("Browser Push needs a trusted HTTPS connection. Open Parcel Nexus using its HTTPS address, then reinstall it from that address if you added the HTTP version to your Home Screen.");
  }

  if (!isBrowserPushSupported()) {
    const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isHomeScreen = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    throw new Error(
      isAppleMobile && !isHomeScreen
        ? "Open Parcel Nexus from its Home Screen icon, not in a browser tab. Browser Push requires iOS or iPadOS 16.4 or later."
        : isAppleMobile
          ? "Browser Push is not available in this Home Screen app. Check that your iPhone or iPad is running iOS or iPadOS 16.4 or later."
          : "This browser does not support Browser Push. Try another browser on this device."
    );
  }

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
  await subscription.unsubscribe();
}
