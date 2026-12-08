import { io } from "socket.io-client";

import { getAccessToken } from "./tokenStorage.js";
import { assertCurrentAuthAccount } from './authTabSync.js';

let realtimeSocket = null;
let activeConsumers = 0;
let paused = false;

export function pauseRealtimeSocket(value) {
  paused = value;
  if (paused) realtimeSocket?.disconnect();
  else if (activeConsumers && realtimeSocket && !realtimeSocket.connected) realtimeSocket.connect();
}

function createRealtimeSocket() {
  return io({
    path: "/socket.io",
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
    auth: (callback) => {
      try { assertCurrentAuthAccount(); callback({ token: getAccessToken() }); }
      catch { callback({ token: null }); }
    }
  });
}

export function acquireRealtimeSocket() {
  if (!realtimeSocket) {
    realtimeSocket = createRealtimeSocket();
  }

  activeConsumers += 1;

  if (!paused && !realtimeSocket.connected) {
    realtimeSocket.connect();
  }

  return realtimeSocket;
}

export function releaseRealtimeSocket() {
  activeConsumers = Math.max(0, activeConsumers - 1);

  if (activeConsumers === 0 && realtimeSocket) {
    realtimeSocket.disconnect();
  }
}
