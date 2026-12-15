import webPush from "web-push";

import { pool } from "../db/pool.js";
import { ACTIVE_SESSIONS_PATH } from '../utils/securityAlerts.js';
import { browserNotificationCopy } from '../utils/notificationCopy.js';

let configuredSignature = "";

function getVapidConfiguration() {
  const subject = process.env.VAPID_SUBJECT?.trim() || "";
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";

  if (!subject || !publicKey || !privateKey) {
    return null;
  }

  return { subject, publicKey, privateKey };
}

function configureWebPush() {
  const configuration = getVapidConfiguration();

  if (!configuration) {
    return null;
  }

  const signature = `${configuration.subject}:${configuration.publicKey}`;

  if (configuredSignature !== signature) {
    webPush.setVapidDetails(
      configuration.subject,
      configuration.publicKey,
      configuration.privateKey
    );
    configuredSignature = signature;
  }

  return configuration;
}

function isPermanentSubscriptionError(error) {
  return error?.statusCode === 404 || error?.statusCode === 410;
}

async function deactivateSubscription(pushSubscriptionId) {
  await pool.query(
    `
      UPDATE push_subscriptions
      SET is_active = FALSE
      WHERE push_subscription_id = $1
    `,
    [pushSubscriptionId]
  );
}

export function getWebPushPublicConfiguration() {
  const configuration = configureWebPush();

  return {
    configured: Boolean(configuration),
    public_key: configuration?.publicKey || null
  };
}

export async function sendBrowserPush({ userId, notification, subscriptionIds, pushVariant, role }) {
  const targetIds = notification.type === 'NEW_DEVICE_SIGN_IN' ? subscriptionIds || [] : subscriptionIds;
  const configuration = configureWebPush();

  if (!configuration) {
    return {
      channel: "BROWSER_PUSH",
      delivered: false,
      skipped: true,
      reason: "NOT_CONFIGURED"
    };
  }

  const subscriptionsResult = await pool.query(
    `
      SELECT
        push_subscription_id,
        endpoint,
        p256dh_key,
        auth_key
      FROM push_subscriptions
      WHERE user_id = $1
        AND is_active = TRUE
        ${targetIds ? 'AND push_subscription_id = ANY($2::uuid[])' : ''}
    `,
    targetIds ? [userId, targetIds] : [userId]
  );

  if (subscriptionsResult.rows.length === 0) {
    return {
      channel: "BROWSER_PUSH",
      delivered: false,
      skipped: true,
      reason: "NO_ACTIVE_SUBSCRIPTIONS"
    };
  }

  let url = '/dashboard';
  let actionLabel = null;
  if (notification.type === 'NEW_DEVICE_SIGN_IN') { url = ACTIVE_SESSIONS_PATH; actionLabel = 'Review sessions'; }
  else if (notification.type === 'PARCEL_COLLECTED') { url = '/dashboard?tab=history'; actionLabel = 'View history'; }
  else if (notification.type === 'DISPUTE_UPDATED') {
    const id = notification.related_dispute_id;
    url = !id ? '/issues' : role === 'RESIDENT' ? `/issues/${id}` : `/issues?dispute_id=${id}`;
    actionLabel = 'Open issue';
  } else if (notification.type === 'PASSWORD_CHANGED') { url = '/dashboard?account_settings=security'; actionLabel = 'Open security'; }
  else if (notification.related_parcel_id) {
    url = `/dashboard?parcel_id=${encodeURIComponent(notification.related_parcel_id)}`;
    actionLabel = 'View parcel';
  }
  const payload = JSON.stringify({
    ...browserNotificationCopy(notification.type, pushVariant),
    data: {
      url,
      action_label: actionLabel,
      notification_id: notification.notification_id,
      type: notification.type,
      related_parcel_id: notification.related_parcel_id || null
    }
  });
  let deliveredCount = 0;
  let deactivatedCount = 0;

  await Promise.all(
    subscriptionsResult.rows.map(async (row) => {
      try {
        await webPush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: {
              p256dh: row.p256dh_key,
              auth: row.auth_key
            }
          },
          payload,
          {
            TTL: 86400,
            urgency: "normal"
          }
        );
        deliveredCount += 1;
      } catch (error) {
        if (isPermanentSubscriptionError(error)) {
          await deactivateSubscription(row.push_subscription_id);
          deactivatedCount += 1;
          return;
        }

        console.error(
          `Browser Push delivery failed for notification ${notification.notification_id}.`
        );
      }
    })
  );

  return {
    channel: "BROWSER_PUSH",
    delivered: deliveredCount > 0,
    delivered_count: deliveredCount,
    deactivated_count: deactivatedCount
  };
}
