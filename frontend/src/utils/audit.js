import { csvExportFilename } from './exportFilenames.js';
import { assignmentRoom, auditDayKey, auditLabel, displayValue, malaysiaAuditDate, recordedRoomName } from '../../../backend/shared/auditPresentation.mjs';
export { auditActionCategory, auditActionGroups, auditActorName, auditDayKey, auditEntityReference, auditLabel, auditSummary, malaysiaAuditDate, malaysiaAuditTime } from '../../../backend/shared/auditPresentation.mjs';

export function auditQuery({ search = "", date = "", from = "", to = "", actions = [], role = "", page, limit } = {}) {
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (date) params.set("date", date);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  [...new Set(actions)].forEach((action) => params.append("action", action));
  if (role) params.set("role", role);
  if (page !== undefined) params.set("page", String(page));
  if (limit !== undefined) params.set("limit", String(limit));
  return params.toString();
}

export function auditDateRange(preset, custom = {}, now = new Date()) {
  if (preset === 'custom') return { from: custom.from || '', to: custom.to || '' };
  const days = { today: 1, week: 7, month: 30 }[preset] || 30;
  return { from: auditDayKey(new Date(now.getTime() - (days - 1) * 86400000)), to: auditDayKey(now) };
}
export function auditDayHeading(value, now = new Date()) {
  const key = auditDayKey(value);
  const today = auditDayKey(now);
  const yesterday = auditDayKey(new Date(now.getTime() - 86400000));
  const prefix = key === today ? "Today - " : key === yesterday ? "Yesterday - " : "";
  return prefix + malaysiaAuditDate(value, { weekday: "short" });
}

export function auditRelativeTime(value, now = Date.now()) {
  const timestamp = new Date(value).getTime();
  if (!value || Number.isNaN(timestamp)) return "";
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// Display only known business fields, never an unfiltered metadata dump.
const SAFE_FIELDS = new Set([
  "tracking_number", "dispute_reference", "courier", "unit", "issue_type", "status",
  "previous_status", "new_status", "assigned_staff_user_id", "resolved_by_user_id",
  "reported_on_behalf", "handler_added", "handler_removed", "assigned_handler", "closure_outcome",
  "reported_delivery_date", "summary_updated", "attachment_change",
  "courier_name", "courier_code", "contact_number", "badge_color",
  "dataset", "format", "filename", "record_count",
  "collection_days", "reminder_days", "enabled", "management_email", "applies_to",
  "sender_role", "account_role", "account_status", "collection_deadline",
  "first_name", "last_name", "email", "phone_number", "description_updated", "evidence_count_changed",
  "failure_reason", "device", "scope", "delivery_outcome", "reason", "session_id",
  "scanned_tracking_number", "expected_tracking_number", "verified_by", "parcel_count", "scanned_count",
  "ready_count", "parcels_uncollected", "parcel_photo", "delivery_contact_changed"
]);


export function auditDescription(log) {
  const description = (log.description || 'No description available.').replace(/\bDisputes\b/g, 'Issues').replace(/\bDispute\b/g, 'Issue').replace(/\bdisputes\b/g, 'issues').replace(/\bdispute\b/g, 'issue');
  if (log.entity_type !== "PARCEL_ROOM" && !["Parcel Room Assignment Changed", "Parcel Room Changed"].includes(log.action)) return description;
  return description.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[room reference]");
}

export function auditMetadataRows(metadata, { entityType = "" } = {}) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];
  const rows = Object.entries(metadata)
    .filter(([key, value]) => SAFE_FIELDS.has(key) && (value === null || typeof value !== "object"))
    .map(([key, value]) => ({ label: auditLabel(key), value: displayValue(value, key) }));
  if (entityType === 'DATA_EXPORT' && Array.isArray(metadata.filters)) {
    rows.push({ label: 'Filters', value: metadata.filters.filter(value => typeof value === 'string').join(' · ') || 'None' });
  }
  if (Array.isArray(metadata.parcel_tracking_numbers)) rows.push({ label: "Parcels", value: metadata.parcel_tracking_numbers.filter(value => typeof value === 'string').join(', ') });
  if (typeof metadata.previous_collection?.collection_id === 'string') rows.push({ label: 'Previous Collection', value: metadata.previous_collection.collection_id });
  if (Object.hasOwn(metadata, "previous_parcel_room_name") || Object.hasOwn(metadata, "previous_parcel_room_id")) {
    rows.push({ label: "Previous Room", value: assignmentRoom(metadata, "previous_parcel_room_name", "previous_parcel_room_id") });
    rows.push({ label: "New Room", value: assignmentRoom(metadata, "parcel_room_name", "parcel_room_id") });
  } else if (Object.hasOwn(metadata, "parcel_room_name") || Object.hasOwn(metadata, "parcel_room_id")) {
    rows.push({ label: "Parcel Room", value: assignmentRoom(metadata, "parcel_room_name", "parcel_room_id") });
  }
  if (entityType === "PARCEL_ROOM") {
    if (Object.hasOwn(metadata, "name")) rows.push({ label: "Room", value: recordedRoomName(metadata.name) });
    if (typeof metadata.is_active === "boolean") rows.push({ label: "Availability", value: metadata.is_active ? "In Use" : "Out of Use" });
    for (const [key, label] of [["name", "Room name"], ["description", "Description"], ["is_active", "Availability"]]) {
      const change = metadata.changes?.[key];
      if (change && typeof change === "object" && "before" in change && "after" in change) {
        const value = (item) => key === "name" ? recordedRoomName(item) : key === "is_active" && typeof item === "boolean" ? (item ? "In Use" : "Out of Use") : displayValue(item, key);
        rows.push({ label: `${label} changed`, value: `${value(change.before)} -> ${value(change.after)}` });
      }
    }
  }
  if (metadata.changes && typeof metadata.changes === "object") {
    const roomChange = metadata.changes.parcel_room;
    if (roomChange && typeof roomChange === "object" && "before" in roomChange && "after" in roomChange) {
      const value = (item) => item === null ? "Not Assigned" : recordedRoomName(item);
      rows.push({ label: "Parcel Room changed", value: `${value(roomChange.before)} -> ${value(roomChange.after)}` });
    }
    Object.entries(metadata.changes).filter(([key]) => SAFE_FIELDS.has(key) || (entityType === 'SYSTEM_CONFIGURATION' && key === 'name')).forEach(([key, change]) => {
      if (key === 'delivery_contact_changed' && change === true) {
        rows.push({ label: 'Delivery contact', value: 'Changed' });
        return;
      }
      if (key === 'attachment_change' && ['Added', 'Removed', 'Replaced'].includes(change)) {
        rows.push({ label: 'Evidence', value: change });
        return;
      }
      if (change && typeof change === "object" && "before" in change && "after" in change) {
        rows.push({ label: `${auditLabel(key)} changed`, value: `${displayValue(change.before, key)} -> ${displayValue(change.after, key)}` });
      } else if (typeof change === "boolean") {
        rows.push({ label: auditLabel(key), value: displayValue(change, key) });
      }
    });
  }
  // Staff response content is private; the backend records only the field names.
  if (Array.isArray(metadata.changed_fields)) {
    const names = metadata.changed_fields.filter((key) => SAFE_FIELDS.has(key) || ["guard_response", "admin_resolution_notes"].includes(key));
    if (names.length) rows.push({ label: "Updated fields", value: names.map(auditLabel).join(", ") });
  }
  return rows;
}

export function auditExportFilename(disposition) {
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition.match(/filename="([^"]+)"|filename=([^;]+)/i);
  let filename = plain?.[1] || plain?.[2] || csvExportFilename('Audit Log');
  if (encoded) {
    try { filename = decodeURIComponent(encoded); } catch { /* Use the plain filename if malformed. */ }
  }
  return filename.trim().split(/[\\/]/).pop().replace(/[\x00-\x1f]/g, "") || csvExportFilename('Audit Log');
}
