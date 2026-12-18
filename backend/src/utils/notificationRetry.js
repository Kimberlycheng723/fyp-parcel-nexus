import { setTimeout as delay } from 'node:timers/promises';

export async function retryNotificationDelivery(send, isTransient, { attempts = 3, wait = delay } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await send(); }
    catch (error) {
      if (attempt >= attempts || !isTransient(error)) throw error;
      await wait(1000 * 2 ** (attempt - 1));
    }
  }
}

export function isTransientEmailError(error) {
  const status = Number(error?.responseCode);
  // Retry explicit temporary SMTP rejections and pre-delivery connection failures.
  return (status >= 400 && status < 500) || ['EDNS', 'ECONNREFUSED', 'EAI_AGAIN'].includes(error?.code)
    || (error?.code === 'ETIMEDOUT' && ['CONN', 'EHLO'].includes(error?.command));
}

export function isTransientPushError(error) {
  const status = Number(error?.statusCode);
  return status === 408 || status === 429 || (status >= 500 && status < 600)
    || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(error?.code);
}
