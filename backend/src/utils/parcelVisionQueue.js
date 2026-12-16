import { setTimeout as delay } from 'node:timers/promises';

export async function requestWhenVisionReady(send, signal, pause = delay) {
  for (;;) {
    signal.throwIfAborted();
    const response = await send(signal);
    if (response.status !== 429) return response;
    await response.body?.cancel();
    await pause(500, undefined, { signal });
  }
}
