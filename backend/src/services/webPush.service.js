import webPush from "web-push";

import { pool } from "../db/pool.js";
import { ACTIVE_SESSIONS_PATH } from '../utils/securityAlerts.js';
import { browserNotificationCopy } from '../utils/notificationCopy.js';
import { isTransientPushError, retryNotificationDelivery } from '../utils/notificationRetry.js';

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

// Opening the push marks its notification read once the app loads.
function withReadMarker(path, notificationId) {
  if (!notificationId) return path;
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('read_notification', notificationId);
  return `${base}?${params}`;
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

  // Only browsers where this account is still signed in. Session expiry alone does not stop
  // push; signing out, signing out remotely and account-wide sign-outs do.
  const subscriptionsResult = await pool.query(
    `
      SELECT
        ps.push_subscription_id,
        ps.endpoint,
        ps.p256dh_key,
        ps.auth_key
      FROM push_subscriptions ps
      JOIN auth_sessions s ON s.session_id = ps.session_id AND s.user_id = ps.user_id AND s.revoked_at IS NULL
      JOIN users u ON u.user_id = ps.user_id AND u.session_version = s.account_version
      WHERE ps.user_id = $1
        AND ps.is_active = TRUE
        ${targetIds ? 'AND ps.push_subscription_id = ANY($2::uuid[])' : ''}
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
  } else if (['PASSWORD_CHANGED', 'PASSWORD_RESET_COMPLETED', 'ACCOUNT_EMAIL_CHANGED'].includes(notification.type)) { url = '/dashboard?account_settings=security'; actionLabel = 'Open security'; }
  else if (notification.related_parcel_id) {
    url = `/dashboard?parcel_id=${encodeURIComponent(notification.related_parcel_id)}`;
    actionLabel = 'View parcel';
  }
  else if (['PARCEL_ARRIVAL', 'PARCEL_OVERDUE'].includes(notification.type)) { actionLabel = 'View parcels'; }
  const payload = JSON.stringify({
    ...browserNotificationCopy(notification.type, pushVariant, notification),
    data: {
      url: withReadMarker(url, notification.notification_id),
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
        await retryNotificationDelivery(async () => {
          // Each attempt must still belong to a signed-in account on this browser.
          const active = await pool.query(`SELECT ps.endpoint, ps.p256dh_key, ps.auth_key FROM push_subscriptions ps
            JOIN auth_sessions s ON s.session_id=ps.session_id AND s.user_id=ps.user_id AND s.revoked_at IS NULL
            JOIN users u ON u.user_id=ps.user_id AND u.session_version=s.account_version AND u.status='ACTIVE'
            JOIN notification_preferences np ON np.user_id=ps.user_id AND np.notification_type=$3 AND np.browser_push_enabled
            JOIN notifications n ON n.notification_id=$4 AND n.recipient_user_id=ps.user_id
            WHERE ps.push_subscription_id=$1 AND ps.user_id=$2 AND ps.is_active AND n.thread_count=$5`,
          [row.push_subscription_id, userId, notification.type, notification.notification_id, notification.thread_count || 1]);
          if (!active.rowCount) return false;
          const subscription = active.rows[0];
          await webPush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh_key, auth: subscription.auth_key }
            },
            payload,
            { TTL: 86400, urgency: 'normal', timeout: 8000 }
          );
          deliveredCount += 1;
        }, isTransientPushError);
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
