import { getAccessToken } from "./tokenStorage.js";
import { assertCurrentAuthAccount } from './authTabSync.js';
import { auditQuery } from "../utils/audit.js";
import { readChatbotReply } from "../utils/chatbot.js";
import { traceQuery } from "../utils/parcelTrace.js";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";
const SESSION_EXPIRED_EVENT = "parcel-nexus-session-expired";

// Android phone model (e.g. CPH2211) from Chrome-based browsers, so sessions can show "OPPO CPH2211".
// Other browsers (Safari, Firefox) don't offer it, and the value simply stays empty.
let deviceModel = '';
const deviceModelReady = Promise.resolve()
  .then(() => navigator.userAgentData?.getHighEntropyValues?.(['model']))
  .then(data => { deviceModel = String(data?.model || '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, 40); })
  .catch(() => {});

export function waitForDeviceModel() {
  return Promise.race([deviceModelReady, new Promise(resolve => window.setTimeout(resolve, 500))]);
}

function notifySessionExpired() {
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

function buildHeaders(options = {}, isFormData = false) {
  const headers = {
    ...(options.headers || {})
  };

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  const token = options.accessToken ?? getAccessToken();

  if (deviceModel) headers["X-Device-Model"] = deviceModel;

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

export async function apiRequest(path, options = {}) {
  assertCurrentAuthAccount();
  const { accessToken, readResponse, ...requestOptions } = options;
  const requestToken = accessToken ?? getAccessToken();
  const isFormData = options.body instanceof FormData;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers: buildHeaders(options, isFormData),
    body: options.body ? (isFormData ? options.body : JSON.stringify(options.body)) : undefined
  });

  if (response.ok && readResponse && response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
    return readResponse(response);
  }
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && requestToken && requestToken === getAccessToken()) {
      notifySessionExpired();
    }

    const error = new Error(data.message || "Request failed. Please try again.");
    error.status = response.status;
    error.errors = data.errors;
    error.fieldErrors = data.fieldErrors;
    error.code = data.code;
    error.retryAfter = response.headers.get("Retry-After");
    throw error;
  }

  return data;
}

export async function sendChatbotMessage({ message, history = [] }, options = {}) {
  const data = await apiRequest("/chatbot/message", {
    ...options,
    method: "POST",
    body: { message, history }
  });
  return { reply: readChatbotReply(data) };
}

export function getChatbotAvailability(options = {}) {
  return apiRequest('/chatbot/availability', options);
}

export async function apiDownload(path, options = {}) {
  return authenticatedDownload(`${API_BASE_URL}${path}`, options);
}

async function authenticatedDownload(url, options = {}) {
  assertCurrentAuthAccount();
  const requestToken = options.accessToken ?? getAccessToken();
  const response = await fetch(url, {
    ...options,
    headers: buildHeaders(options, true)
  });

  if (!response.ok) {
    if (response.status === 401 && requestToken && requestToken === getAccessToken()) {
      notifySessionExpired();
    }

    const data = await response.json().catch(() => ({}));
    const error = new Error(data.message || "Download failed. Please try again.");
    error.status = response.status;
    throw error;
  }

  return {
    blob: await response.blob(),
    filename: response.headers.get("Content-Disposition") || "",
    contentType: response.headers.get("Content-Type") || ""
  };
}

export function getParcelRegistrationPhoto(photoPath, options = {}) {
  if (!/^\/uploads\/parcels\/\d+-[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i.test(photoPath || '')) {
    return Promise.reject(new Error('Parcel photo unavailable.'));
  }
  const backend = API_BASE_URL.replace(/\/+$/, '').replace(/\/api$/, '');
  return authenticatedDownload(`${backend}${photoPath}`, options);
}

export function getAuditLogs(filters, options = {}) {
  return apiRequest(`/audit-logs?${auditQuery(filters)}`, options);
}

export function getParcelTrace(path, filters = {}, options = {}) {
  return apiRequest(`/parcel-trace/${path}?${traceQuery(filters)}`, options);
}
export function searchParcelTraceVision(body, options = {}) {
  return apiRequest('/parcel-trace/vision/search', { ...options, method: 'POST', body });
}
export function searchSimilarParcelPhotos(body, { onProgress, ...options } = {}) {
  return apiRequest('/parcel-trace/similar/search', {
    ...options, method: 'POST', body,
    ...(onProgress && {
      headers: { ...options.headers, Accept: 'application/x-ndjson' },
      readResponse: async response => {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = '';
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) throw new Error('The photo search ended before results arrived.');
            pending += decoder.decode(value, { stream: true });
            const lines = pending.split('\n');
            pending = lines.pop();
            for (const line of lines) {
              if (!line) continue;
              const event = JSON.parse(line);
              if (event.error) throw new Error(event.error);
              if (event.result) return event.result;
              if (event.progress) onProgress(event.progress);
            }
          }
        } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      }
    })
  });
}
export function uploadParcelTraceReference(file, options = {}) {
  const body = new FormData();
  body.set('reference', file);
  return apiRequest('/parcel-trace/similar/references', { ...options, method: 'POST', body });
}
export function getParcelTraceReference(id, options = {}) {
  return apiDownload(`/parcel-trace/similar/references/${encodeURIComponent(id)}`, options);
}
export function manageParcelTraceReference(id, method) {
  return apiRequest(`/parcel-trace/similar/references/${encodeURIComponent(id)}`, { method });
}
export function getParcelTraceVisionPhoto(source, id, options = {}) {
  return apiDownload(`/parcel-trace/vision/photos/${encodeURIComponent(source)}/${encodeURIComponent(id)}`, options);
}
export function mutateParcelInvestigation(path, body, method = 'POST', filters = {}) {
  return apiRequest(`/parcel-trace/investigations${path}?${traceQuery(filters)}`, { method, body });
}
export function getParcelTracePhoto(parcelId, evidenceId, filters, options = {}) {
  const { photoSource, ...downloadOptions } = options;
  const resource = evidenceId ? photoSource === 'REGISTRATION' ? `registration-photos/${evidenceId}/photo` : `evidence/${evidenceId}/photo` : 'registration-photo';
  return apiDownload(`/parcel-trace/parcels/${parcelId}/${resource}?${traceQuery(filters)}`, downloadOptions);
}

export function exportAuditLogs(filters, options = {}) {
  const { search, date, from, to, actions, role } = filters;
  return apiDownload(`/audit-logs/export?${auditQuery({ search, date, from, to, actions, role })}`, options);
}

export function getResidentParcelSummary() {
  return apiRequest("/resident/parcels/summary");
}

export function getResidentParcels({ tab = "pending", search = "", page = 1, limit = 10, parcelRoomId = "", sort = "" } = {}, options = {}) {
  const params = new URLSearchParams({
    tab,
    page: String(page),
    limit: String(limit)
  });

  if (search) {
    params.set("search", search);
  }
  if (parcelRoomId) params.set('parcel_room_id', parcelRoomId);
  if (sort) params.set('sort', sort);

  return apiRequest(`/resident/parcels?${params.toString()}`, options);
}

export function getResidentParcelDetails(parcelId, options = {}) {
  return apiRequest(`/resident/parcels/${parcelId}`, options);
}

export function getResidentCollectionPhoto(parcelId, options = {}) {
  return apiDownload(`/resident/parcels/${parcelId}/collection-photo`, options);
}

export function createResidentCollection(parcelIds) {
  return apiRequest("/resident/collections", {
    method: "POST",
    body: parcelIds === undefined ? {} : { parcel_ids: parcelIds }
  });
}

export function cancelResidentCollection(collectionId) {
  return apiRequest(`/resident/collections/${collectionId}/cancel`, { method: 'POST', body: {} });
}

export function verifyGuardCollection(token) {
  return apiRequest("/guard/collections/verify", {
    method: "POST",
    body: { token }
  });
}

export function getActiveCollectionVerifications(options = {}) {
  return apiRequest("/resident/collection-verifications/active", options);
}
export function getGuardActiveCollections(options = {}) {
  return apiRequest('/guard/collection-verifications/active', options);
}
export function scanGuardCollectionParcel(sessionId, tracking, parcelId) {
  return apiRequest(`/collection-verifications/${sessionId}/scan`, { method: 'POST', body: { scanned_tracking_number: tracking, ...(parcelId ? { parcel_id: parcelId } : {}) } });
}
export function requestCollectionAddition(sessionId, parcel) {
  return apiRequest(`/collection-verifications/${sessionId}/additions`, { method: 'POST', body: { parcel_id: parcel.parcel_id, tracking_number: parcel.tracking_number } });
}
export function respondCollectionAddition(sessionId, requestId, decision) {
  return apiRequest(`/collection-verifications/${sessionId}/additions/${requestId}`, { method: 'POST', body: { decision } });
}
export function removeCollectionParcel(sessionId, parcelId) {
  return apiRequest(`/collection-verifications/${sessionId}/parcels/${parcelId}`, { method: 'DELETE', body: {} });
}

export function getCollectionVerification(sessionId, options = {}) {
  return apiRequest(`/collection-verifications/${sessionId}`, options);
}

export function verifyCollectionBarcode(sessionId, parcelId, input) {
  return apiRequest(`/collection-verifications/${sessionId}/parcels/${parcelId}/barcode`, { method: "POST", body: input });
}

export function uploadCollectionPhoto(sessionId, parcelId, photo) {
  const body = new FormData();
  body.append("photo", photo);
  return apiRequest(`/collection-verifications/${sessionId}/parcels/${parcelId}/photo`, { method: "PUT", body });
}

export function getCollectionPhoto(sessionId, parcelId, options = {}) {
  return apiDownload(`/collection-verifications/${sessionId}/parcels/${parcelId}/photo`, options);
}

export function confirmCollectionVerification(sessionId) {
  return apiRequest(`/collection-verifications/${sessionId}/confirm`, { method: "POST", body: {} });
}

export function cancelCollectionVerification(sessionId, lastParcelId) {
  return apiRequest(`/collection-verifications/${sessionId}/cancel`, { method: "POST", body: lastParcelId ? { last_parcel_id: lastParcelId } : {} });
}

export function sendPasswordResetLink(email) {
  return apiRequest("/auth/forgot-password", {
    method: "POST",
    body: { email }
  });
}

export function requestProfileEmailChange(email) {
  return apiRequest("/profile/email-change/request", {
    method: "POST",
    body: { email }
  });
}

export function confirmProfileEmailChange(token) {
  return apiRequest("/profile/email-change/confirm", {
    method: "POST",
    body: { token }
  });
}

export function getNotifications({ page = 1, limit = 10, unreadOnly = false } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit)
  });

  if (unreadOnly) {
    params.set("unread_only", "true");
  }

  return apiRequest(`/notifications?${params.toString()}`);
}

export function getUnreadNotificationCount() {
  return apiRequest("/notifications/unread-count");
}

export function markNotificationRead(notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, {
    method: "PATCH"
  });
}

export function markAllNotificationsRead() {
  return apiRequest("/notifications/read-all", {
    method: "PATCH"
  });
}

export function getNotificationPreferences() {
  return apiRequest("/notification-preferences");
}

export function updateNotificationPreferences(preferences) {
  return apiRequest("/notification-preferences", {
    method: "PATCH",
    body: { preferences }
  });
}

export function getBrowserPushPublicKey() {
  return apiRequest("/push-subscriptions/vapid-public-key");
}

export function saveBrowserPushSubscription(subscription) {
  return apiRequest("/push-subscriptions", {
    method: "POST",
    body: { subscription }
  });
}

export function deleteBrowserPushSubscription(endpoint) {
  return apiRequest("/push-subscriptions", {
    method: "DELETE",
    body: { endpoint }
  });
}

export function getEligibleDisputeParcels({ search = "", trackingNumber = '', page = 1, limit = 100, residentUserId } = {}, options = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit)
  });

  if (search) {
    params.set("search", search);
  }
  if (trackingNumber) params.set('tracking_number', trackingNumber);

  if (residentUserId) params.set('resident_user_id', residentUserId);
  return apiRequest(`${residentUserId ? '/issues/on-behalf/eligible-parcels' : '/issues/eligible-parcels'}?${params.toString()}`, options);
}

export function getIssueCouriers(options = {}) {
  return apiRequest('/issues/couriers', options);
}

export function checkIssueTrackingNumber(trackingNumber, options = {}) {
  return apiRequest(`/issues/tracking-check?${new URLSearchParams({tracking_number: trackingNumber})}`, options);
}

export function createResidentDispute(payload, options = {}) {
  return submitIssueReport(payload, options, '/issues');
}

export function createStaffIssue(payload, options = {}) {
  return submitIssueReport(payload, options, '/issues/on-behalf');
}

function submitIssueReport({ parcelId, issueType, description, summary = '', trackingNumber = '', courierName = '', courierId = '', deliveryDate = '', evidence = [], draftVersion, residentUserId }, options, path) {
  const formData = new FormData();
  if (parcelId) formData.append('parcel_id', parcelId);
  if (draftVersion !== undefined) formData.append('draft_version', String(draftVersion));
  if (path === '/issues/on-behalf') formData.append('resident_user_id', residentUserId);
  formData.append('reported_tracking_number', trackingNumber);
  formData.append('reported_courier_name', courierName);
  formData.append('reported_courier_id', courierId);
  formData.append('summary', summary);
  formData.append('reported_delivery_date', deliveryDate);
  formData.append("issue_type", issueType);
  formData.append("description", description);
  evidence.forEach((file) => formData.append("evidence", file));

  return apiRequest(path, {
    ...options,
    method: "POST",
    body: formData
  });
}

export function getIssueDraft({ staffDraft = false, ...options } = {}) {
  return apiRequest(staffDraft ? '/issues/on-behalf/draft' : '/issues/draft', options);
}

export function saveIssueDraft({ payload, version, keptEvidenceIds, evidence }, { staffDraft = false, ...options } = {}) {
  const body = new FormData();
  body.append('payload', JSON.stringify(payload));
  body.append('version', String(version));
  body.append('kept_evidence_ids', JSON.stringify(keptEvidenceIds));
  evidence.forEach(file => body.append('evidence', file));
  return apiRequest(staffDraft ? '/issues/on-behalf/draft' : '/issues/draft', { ...options, method: 'PUT', body, keepalive: evidence.length === 0 });
}

export function deleteIssueDraft(version, { staffDraft = false, ...options } = {}) {
  return apiRequest(staffDraft ? '/issues/on-behalf/draft' : '/issues/draft', { ...options, method: 'DELETE', body: { version } });
}

export function getIssueDraftPhoto(evidenceId, { staffDraft = false, ...options } = {}) {
  return apiDownload(`${staffDraft ? '/issues/on-behalf/draft' : '/issues/draft'}/evidence/${encodeURIComponent(evidenceId)}`, options);
}

export function getDisputes({
  status = "",
  issueType = "",
  search = "",
  assignment = "",
  openOverWeek = false,
  sort = "LATEST_ACTIVITY",
  page = 1,
  limit = 10,
  createdFrom = '',
  createdTo = ''
} = {}, options = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit)
  });

  if (status) params.set("status", status);
  if (issueType) params.set("issue_type", issueType);
  if (search) params.set("search", search);
  if (assignment) params.set("assignment", assignment);
  if (openOverWeek) params.set('open_over_week', 'true');
  if (sort) params.set("sort", sort);
  if (createdFrom) params.set('created_from', createdFrom);
  if (createdTo) params.set('created_to', createdTo);

  return apiRequest(`/issues?${params.toString()}`, options);
}

export function getDispute(disputeId) {
  return apiRequest(`/issues/${disputeId}`);
}

export function getDisputeHistory(disputeId) {
  return apiRequest(`/issues/${disputeId}/history`);
}

export function getDisputeEvidence(disputeId, evidenceId) {
  return apiDownload(`/issues/${disputeId}/evidence/${evidenceId}`);
}

export function updateResidentDispute({
  disputeId,
  issueType,
  description,
  summary,
  keptEvidenceIds,
  trackingNumber, courierName, deliveryDate,
  evidence = []
}) {
  const formData = new FormData();
  formData.append("issue_type", issueType);
  formData.append("description", description);
  if (summary !== undefined) formData.append('summary', summary);
  formData.append("kept_evidence_ids", JSON.stringify(keptEvidenceIds));
  if (trackingNumber !== undefined) formData.append('reported_tracking_number', trackingNumber);
  if (courierName !== undefined) formData.append('reported_courier_name', courierName);
  if (deliveryDate !== undefined) formData.append('reported_delivery_date', deliveryDate);
  evidence.forEach((file) => formData.append("evidence", file));

  return apiRequest(`/issues/${disputeId}`, {
    method: "PATCH",
    body: formData
  });
}

export function deleteResidentDispute(disputeId) {
  return apiRequest(`/issues/${disputeId}`, { method: "DELETE" });
}

export function getDisputeMessages(disputeId, { page = 1, limit = 100, scope } = {}, options = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (scope) params.set('scope', scope);
  return apiRequest(`/issues/${disputeId}/messages?${params.toString()}`, options);
}

export function markDisputeMessagesRead(disputeId, messageIds, options = {}) {
  return apiRequest(`/issues/${disputeId}/messages/read`, { ...options, method: 'POST', body: { message_ids: messageIds } });
}

export function getDisputeMessagePhoto(disputeId, messageId, options = {}) {
  return apiDownload(`/issues/${encodeURIComponent(disputeId)}/messages/${encodeURIComponent(messageId)}/photo`, options);
}

export function sendDisputeMessage(disputeId, message, { internal = false, mentionUserIds = [], photo } = {}, options = {}) {
  let body = { message, ...(internal ? { internal, mention_user_ids: mentionUserIds } : {}) };
  if (photo) {
    body = new FormData();
    body.append('photo', photo);
    body.append('message', message);
    if (internal) {
      body.append('internal', 'true');
      body.append('mention_user_ids', JSON.stringify(mentionUserIds));
    }
  }
  return apiRequest(`/issues/${disputeId}/messages`, {
    ...options,
    method: "POST",
    body
  });
}

export function getIssueCollaborationStaff(page = 1, options = {}) {
  return apiRequest(`/issues/collaboration-staff?${new URLSearchParams({ page: String(page), limit: '100' })}`, options);
}

export function joinIssueCollaboration(disputeId) {
  return apiRequest(`/issues/${disputeId}/collaborators/join`, { method: 'POST', body: {} });
}

export function inviteIssueCollaborator(disputeId, userId, options = {}) {
  return apiRequest(`/issues/${disputeId}/collaborators`, { ...options, method: 'POST', body: { user_id: userId } });
}

export function declineIssueCollaboration(disputeId, reason) {
  return apiRequest(`/issues/${disputeId}/collaborators/decline`, { method: 'POST', body: { ...(reason ? { reason } : {}) } });
}

export function assignIssueToSelf(disputeId) {
  return apiRequest(`/issues/${disputeId}/handlers/self`, { method: 'POST', body: {} });
}

export function leaveIssue(disputeId, reason) {
  return apiRequest(`/issues/${disputeId}/handlers/leave`, { method: 'POST', body: { reason } });
}

export function removeIssueHandler(disputeId, userId, reason) {
  return apiRequest(`/issues/${disputeId}/handlers/${userId}/remove`, { method: 'POST', body: { reason } });
}

export function cancelIssueInvitation(disputeId, userId, reason) {
  return apiRequest(`/issues/${disputeId}/collaborators/${userId}/cancel`, { method: 'POST', body: { reason } });
}

export function getIssueInvitations(page = 1, options = {}) {
  return apiRequest(`/issues/invitations?${new URLSearchParams({ page: String(page), limit: '5' })}`, options);
}

export function transitionDispute(disputeId, status, extra = {}) {
  return apiRequest(`/issues/${disputeId}/transition`, {
    method: "PATCH",
    body: { status, ...extra }
  });
}

export function updateGuardDisputeResponse(disputeId, guardResponse) {
  return apiRequest(`/issues/${disputeId}/guard-response`, {
    method: "PATCH",
    body: { guard_response: guardResponse }
  });
}

export function updateAdminDisputeNotes(disputeId, adminResolutionNotes) {
  return apiRequest(`/issues/${disputeId}/admin-resolution-notes`, {
    method: "PATCH",
    body: { admin_resolution_notes: adminResolutionNotes }
  });
}

export function getParcelRooms(options = {}) {
  return apiRequest("/parcel-rooms", options);
}

export function getActiveParcelRooms(options = {}) {
  return apiRequest("/parcel-rooms/active", options);
}

export function createParcelRoom(input) {
  return apiRequest("/parcel-rooms", { method: "POST", body: input });
}

export function updateParcelRoom(roomId, input) {
  return apiRequest(`/parcel-rooms/${encodeURIComponent(roomId)}`, { method: "PATCH", body: input });
}

export function setParcelRoomStatus(roomId, isActive) {
  return apiRequest(`/parcel-rooms/${encodeURIComponent(roomId)}/status`, { method: "PATCH", body: { is_active: isActive } });
}
