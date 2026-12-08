import PDFDocument from "pdfkit";

import { pool } from "../db/pool.js";
import { validateParcelRoomId } from "../utils/parcelRoomValidation.js";
import { getGuardOperations } from './guardOperations.service.js';
import { readCondominiumInformation } from './condominiumInformation.service.js';
import { malaysiaDate } from '../utils/adminOperations.js';

const VALID_PERIODS = ["day", "week", "month"];
const VALID_GUARD_PERIODS = ["today", "day", "week", "month"];
const VALID_REPORT_TYPES = ["dashboard_summary", "parcel_records", "user_account_summary"];
const VALID_REPORT_FORMATS = ["csv", "pdf"];
const BUSINESS_TIME_ZONE = "Asia/Kuala_Lumpur";
const MALAYSIA_OFFSET_HOURS = 8;
const MALAYSIA_OFFSET_MS = MALAYSIA_OFFSET_HOURS * 60 * 60 * 1000;

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function malaysiaParts(date) {
  const shifted = new Date(date.getTime() + MALAYSIA_OFFSET_MS);

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    millisecond: shifted.getUTCMilliseconds()
  };
}

function malaysiaDateToUtcDate(year, month, day, hour = 0, minute = 0, second = 0, millisecond = 0) {
  return new Date(Date.UTC(year, month - 1, day, hour - MALAYSIA_OFFSET_HOURS, minute, second, millisecond));
}

function daysInMalaysiaMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function malaysiaDateInput(date = new Date()) {
  const parts = malaysiaParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function startOfDay(date) {
  const parts = malaysiaParts(date);
  return malaysiaDateToUtcDate(parts.year, parts.month, parts.day);
}

function startOfMonth(date) {
  const parts = malaysiaParts(date);
  return malaysiaDateToUtcDate(parts.year, parts.month, 1);
}

function addDays(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function addMonths(date, months) {
  return addCalendarMonths(date, months);
}

function addCalendarMonths(date, months) {
  const parts = malaysiaParts(date);
  const totalMonth = parts.month - 1 + months;
  const targetYear = parts.year + Math.floor(totalMonth / 12);
  const targetMonth = ((totalMonth % 12) + 12) % 12 + 1;
  const targetDay = Math.min(parts.day, daysInMalaysiaMonth(targetYear, targetMonth));

  return malaysiaDateToUtcDate(
    targetYear,
    targetMonth,
    targetDay,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond
  );
}

function parseDateInput(value) {
  if (!value) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = malaysiaDateToUtcDate(year, month, day);
  const parsedParts = malaysiaParts(date);

  if (
    parsedParts.year !== year ||
    parsedParts.month !== month ||
    parsedParts.day !== day
  ) {
    return null;
  }

  return date;
}

function calculateChangePercent(currentValue, comparisonValue) {
  if (comparisonValue === null || comparisonValue === undefined) {
    return null;
  }

  if (comparisonValue === 0) {
    return currentValue === 0 ? 0 : null;
  }

  return Number((((currentValue - comparisonValue) / comparisonValue) * 100).toFixed(2));
}

function numberValue(value) {
  return Number(value || 0);
}

function titleCaseReportType(value) {
  return String(value)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function reportSlug(value) {
  return String(value || "")
    .replace(/_/g, "-")
    .replace(/[^a-z0-9-]/gi, "")
    .toLowerCase();
}

function displayUserName(user) {
  const name = `${user?.first_name || ""} ${user?.last_name || ""}`.trim();

  if (name) {
    return name;
  }

  return user?.email || "Admin";
}

function formatDateTime(value) {
  if (!value) {
    return "";
  }

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date).replace(",", "");
}

function csvEscape(value) {
  if (value === null || value === undefined) {
    return "";
  }

  const text = String(value);

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function csvRow(values) {
  return values.map(csvEscape).join(",");
}

function csvRoomName(value) {
  const text = String(value || "Not Assigned");
  return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
}

function csvSection(title, rows = []) {
  return [title, ...rows.map(csvRow), ""].join("\n");
}

function createMetadata({ reportType, format, config, requester, startDate, condominiumName }) {
  return {
    reportTitle: `Parcel Nexus ${titleCaseReportType(reportType)} Report`,
    reportType,
    format,
    generatedAt: new Date().toISOString(),
    generatedBy: displayUserName(requester),
    generatedByEmail: requester?.email || "",
    period: config.period,
    rangeStart: toIso(config.start),
    rangeEnd: toIso(config.end),
    systemName: "Parcel Nexus",
    property: condominiumName,
    requestedStartDate: startDate || ""
  };
}

function metadataRows(metadata) {
  return [
    ["Field", "Value"],
    ["Report Title", metadata.reportTitle],
    ["Report Type", metadata.reportType],
    ["Format", metadata.format],
    ["Generated At", metadata.generatedAt],
    ["Generated By", metadata.generatedBy],
    ["Generated By Email", metadata.generatedByEmail],
    ["Period", metadata.period],
    ["Range Start", metadata.rangeStart],
    ["Range End", metadata.rangeEnd],
    ["System Name", metadata.systemName],
    ["Property", metadata.property]
  ];
}

function getPeriodConfig(period, { startDate } = {}) {
  const now = new Date();
  const selectedStart = startDate ? parseDateInput(startDate) : null;

  if (startDate && !selectedStart) {
    return { error: "INVALID_START_DATE" };
  }

  if (selectedStart) {
    if (period === "week") {
      return {
        period,
        label: "Selected 7 days",
        start: selectedStart,
        end: addDays(selectedStart, 7),
        previousStart: addDays(selectedStart, -7),
        previousEnd: selectedStart,
        comparisonLabel: "vs previous 7 days",
        trendStep: "1 day",
        trendFormat: "Dy, DD Mon"
      };
    }

    if (period === "month") {
      const end = addCalendarMonths(selectedStart, 1);
      return {
        period,
        label: "Selected month range",
        start: selectedStart,
        end,
        previousStart: addCalendarMonths(selectedStart, -1),
        previousEnd: selectedStart,
        comparisonLabel: "vs previous month",
        trendStep: "1 day",
        trendFormat: "DD Mon"
      };
    }

    return {
      period: "day",
      label: "Selected day",
      start: selectedStart,
      end: addDays(selectedStart, 1),
      previousStart: addDays(selectedStart, -1),
      previousEnd: selectedStart,
      comparisonLabel: "vs previous day",
      trendStep: "1 hour",
      trendFormat: "HH24:00"
    };
  }

  if (period === "week") {
    const start = addDays(startOfDay(now), -6);
    const previousStart = addDays(start, -7);
    const previousEnd = start;

    return {
      period,
      label: "Last 7 days",
      start,
      end: now,
      previousStart,
      previousEnd,
      comparisonLabel: "vs previous 7 days",
      trendStep: "1 day",
      trendFormat: "Dy, DD Mon"
    };
  }

  if (period === "month") {
    const start = startOfMonth(now);
    const previousStart = addMonths(start, -1);
    const previousEnd = start;

    return {
      period,
      label: "This month",
      start,
      end: now,
      previousStart,
      previousEnd,
      comparisonLabel: "vs previous month",
      trendStep: "1 day",
      trendFormat: "DD Mon"
    };
  }

  const start = startOfDay(now);
  const previousStart = addDays(start, -1);

  return {
    period: "day",
    label: "Today",
    start,
    end: now,
    previousStart,
    previousEnd: start,
    comparisonLabel: "vs yesterday",
    trendStep: "1 hour",
    trendFormat: "HH24:00"
  };
}

function getGuardPeriodConfig(period = "today", { startDate } = {}) {
  const normalizedPeriod = period === "day" ? "today" : period;

  if (!VALID_GUARD_PERIODS.includes(period)) {
    return { error: "INVALID_GUARD_PERIOD" };
  }

  const selectedStart = startDate ? parseDateInput(startDate) : startOfDay(new Date());

  if (startDate && !selectedStart) {
    return { error: "INVALID_START_DATE" };
  }

  if (normalizedPeriod === "week") {
    return {
      period: "week",
      selected: "week",
      label: "Selected 7 days",
      start: selectedStart,
      end: addDays(selectedStart, 7)
    };
  }

  if (normalizedPeriod === "month") {
    return {
      period: "month",
      selected: "month",
      label: "Selected month range",
      start: selectedStart,
      end: addCalendarMonths(selectedStart, 1)
    };
  }

  return {
    period: "day",
    selected: "today",
    label: "Selected day",
    start: selectedStart,
    end: addDays(selectedStart, 1)
  };
}

async function getRangeParcelCount({ start, end }) {
  const result = await pool.query(
    `
      SELECT COUNT(*)::int AS count
      FROM parcels
      WHERE deleted_at IS NULL
        AND created_at >= $1
        AND created_at < $2
    `,
    [start, end]
  );

  return numberValue(result.rows[0]?.count);
}

async function getRangeCollectedCount({ start, end }) {
  const result = await pool.query(
    `
      SELECT COUNT(*)::int AS count
      FROM parcels
      WHERE deleted_at IS NULL
        AND status = 'COLLECTED'
        AND COALESCE(collected_at, updated_at) >= $1
        AND COALESCE(collected_at, updated_at) < $2
    `,
    [start, end]
  );

  return numberValue(result.rows[0]?.count);
}

async function getCurrentPendingAndOverdue() {
  const result = await pool.query(
    `
      SELECT room.name AS parcel_room_name, room.is_active,
        COUNT(*)::int AS pending_collection,
        COUNT(*) FILTER (
          WHERE p.collection_deadline IS NOT NULL
            AND p.collection_deadline < NOW()
        )::int AS overdue_count,
        COUNT(*) FILTER (WHERE p.collection_deadline < NOW() - INTERVAL '60 days')::int AS overdue_over_60_days
      FROM parcels p
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      WHERE p.deleted_at IS NULL AND p.status IN ('PENDING', 'PENDING_COLLECTION')
      GROUP BY room.id, room.name, room.is_active
      ORDER BY COUNT(*) DESC, LOWER(room.name) NULLS LAST, room.id
    `
  );

  return {
    // Totals and room bars share one database snapshot, including overdue parcels.
    pendingCollection: result.rows.reduce((sum, row) => sum + numberValue(row.pending_collection), 0),
    overdueCount: result.rows.reduce((sum, row) => sum + numberValue(row.overdue_count), 0),
    overdueOver60Days: result.rows.reduce((sum, row) => sum + numberValue(row.overdue_over_60_days), 0),
    roomDistribution: result.rows.map((row) => ({
      parcel_room_name: row.parcel_room_name || "Not Assigned",
      is_active: row.is_active,
      count: numberValue(row.pending_collection)
    }))
  };
}

async function tableExists(tableName) {
  const result = await pool.query("SELECT to_regclass($1) AS table_name", [`public.${tableName}`]);
  return Boolean(result.rows[0]?.table_name);
}

async function getDisputeKpi({ start, end, previousStart, previousEnd, comparisonLabel }) {
  const disputesAvailable = await tableExists("disputes");

  if (!disputesAvailable) {
    return {
      kpi: {
        label: "Active Issues",
        available: false,
        value: 0,
        new_count: 0,
        message: "Issue module is not implemented yet."
      },
      summary: {
        available: false,
        items: [],
        message: "Issue module is not implemented yet."
      }
    };
  }

  const result = await pool.query(
    `
      SELECT
        COUNT(*) FILTER (
          WHERE status IN ('OPEN', 'IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN')
        )::int AS open_disputes,
        COUNT(*) FILTER (WHERE created_at >= $1 AND created_at < $2)::int AS new_count,
        COUNT(*) FILTER (WHERE created_at >= $3 AND created_at < $4)::int AS previous_new_count,
        COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_count,
        COUNT(*) FILTER (
          WHERE status IN ('IN_REVIEW_GUARD', 'IN_REVIEW_ADMIN')
        )::int AS in_review_count,
        COUNT(*) FILTER (WHERE status = 'IN_REVIEW_GUARD')::int AS guard_review_count,
        COUNT(*) FILTER (WHERE status = 'IN_REVIEW_ADMIN')::int AS admin_review_count,
        COUNT(*) FILTER (WHERE status = 'ESCALATED')::int AS escalated_count,
        COUNT(*) FILTER (WHERE status = 'RESOLVED')::int AS resolved_count
      FROM disputes
    `,
    [start, end, previousStart, previousEnd]
  );
  const row = result.rows[0] || {};
  const newCount = numberValue(row.new_count);
  const previousNewCount = numberValue(row.previous_new_count);

  return {
    kpi: {
      label: "Active Issues",
      available: true,
      value: numberValue(row.open_disputes),
      new_count: newCount,
      comparison_label: comparisonLabel,
      comparison_value: previousNewCount,
      change_percent: calculateChangePercent(newCount, previousNewCount)
    },
    summary: {
      available: true,
      items: [
        { status: "New", count: numberValue(row.open_count) },
        { status: "In review", count: numberValue(row.guard_review_count) },
        { status: "Escalated", count: numberValue(row.escalated_count) },
        { status: "Investigation (admin)", count: numberValue(row.admin_review_count) },
        { status: "Closed", count: numberValue(row.resolved_count) }
      ],
      message: ""
    }
  };
}

async function getParcelTrend(config) {
  const result = await pool.query(
    `
      WITH buckets AS (
        SELECT generate_series(
          $1::timestamptz,
          $2::timestamptz,
          $3::interval
        ) AS bucket_start
      )
      SELECT
        b.bucket_start,
        LEAST(b.bucket_start + $3::interval, $2::timestamptz) AS bucket_end,
        to_char(b.bucket_start AT TIME ZONE '${BUSINESS_TIME_ZONE}', $4) AS label,
        COUNT(DISTINCT received.parcel_id)::int AS parcels_received,
        COUNT(DISTINCT collected.parcel_id)::int AS collected_same_day
      FROM buckets b
      LEFT JOIN parcels received
        ON received.deleted_at IS NULL
       AND received.created_at >= b.bucket_start
       AND received.created_at < LEAST(b.bucket_start + $3::interval, $2::timestamptz)
      LEFT JOIN parcels collected
        ON collected.deleted_at IS NULL
       AND collected.status = 'COLLECTED'
       AND COALESCE(collected.collected_at, collected.updated_at) >= b.bucket_start
       AND COALESCE(collected.collected_at, collected.updated_at) < LEAST(b.bucket_start + $3::interval, $2::timestamptz)
      WHERE b.bucket_start < $2::timestamptz
      GROUP BY b.bucket_start
      ORDER BY b.bucket_start
    `,
    [config.start, config.end, config.trendStep, config.trendFormat]
  );

  return result.rows.map((row) => ({
    label: row.label,
    bucket_start: row.bucket_start,
    bucket_end: row.bucket_end,
    parcels_received: numberValue(row.parcels_received),
    collected_same_day: numberValue(row.collected_same_day)
  }));
}

async function getStatusDistribution() {
  const result = await pool.query(
    `
      SELECT
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'PENDING_COLLECTION')
            AND (
              collection_deadline IS NULL
              OR collection_deadline >= NOW()
            )
        )::int AS pending_collection,
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'PENDING_COLLECTION')
            AND collection_deadline IS NOT NULL
            AND collection_deadline < NOW()
        )::int AS overdue,
        COUNT(*) FILTER (
          WHERE status = 'COLLECTED'
        )::int AS collected
      FROM parcels
      WHERE deleted_at IS NULL
    `
  );
  const pendingCollection = numberValue(result.rows[0]?.pending_collection);
  const overdue = numberValue(result.rows[0]?.overdue);
  const collected = numberValue(result.rows[0]?.collected);
  const total = pendingCollection + overdue + collected;

  function percentage(count) {
    return total === 0 ? 0 : Number(((count / total) * 100).toFixed(2));
  }

  return [
    {
      status: "Pending Collection",
      count: pendingCollection,
      percentage: percentage(pendingCollection)
    },
    {
      status: "Overdue",
      count: overdue,
      percentage: percentage(overdue)
    },
    {
      status: "Collected",
      count: collected,
      percentage: percentage(collected)
    }
  ];
}

async function getSystemSummary() {
  const result = await pool.query(
    `
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE status = 'ACTIVE' AND role <> 'SUPER_ADMIN') AS active_users,
        (SELECT COUNT(*)::int FROM users WHERE role = 'GUARD') AS guards,
        (SELECT COUNT(*)::int FROM users WHERE role = 'RESIDENT') AS residents,
        (SELECT COUNT(*)::int FROM units) AS units,
        (SELECT COUNT(DISTINCT block)::int FROM units WHERE block IS NOT NULL AND block <> '') AS towers
    `
  );
  const row = result.rows[0] || {};

  return {
    active_users: numberValue(row.active_users),
    guards: numberValue(row.guards),
    residents: numberValue(row.residents),
    units: numberValue(row.units),
    towers: numberValue(row.towers)
  };
}

function getAuditLogSummary() {
  return {
    available: false,
    items: [],
    message: "Audit Log module is not implemented yet."
  };
}

function getParcelDisplayStatus(row) {
  if (row.status === "COLLECTED") {
    return "Collected";
  }

  if (row.is_overdue) {
    return "Overdue";
  }

  return "Pending Collection";
}

function mapGuardParcelRow(row) {
  return {
    parcel_id: row.parcel_id,
    tracking_number: row.tracking_number,
    unit_full_code: row.unit_full_code,
    courier_name: row.courier_name,
    courier_code: row.courier_code,
    courier_badge_color: row.courier_badge_color,
    display_status: getParcelDisplayStatus(row),
    is_overdue: Boolean(row.is_overdue),
    collection_deadline: row.collection_deadline,
    created_at: row.created_at
  };
}

async function getGuardSummary({ start, end }) {
  const result = await pool.query(
    `
      SELECT
        COUNT(*) FILTER (
          WHERE created_at >= $1
            AND created_at < $2
        )::int AS parcels_logged,
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'PENDING_COLLECTION')
        )::int AS pending_collection,
        COUNT(*) FILTER (
          WHERE status = 'COLLECTED'
            AND COALESCE(collected_at, updated_at) >= $1
            AND COALESCE(collected_at, updated_at) < $2
        )::int AS collected_parcels,
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'PENDING_COLLECTION')
            AND collection_deadline IS NOT NULL
            AND collection_deadline < NOW()
        )::int AS overdue_parcels
      FROM parcels
      WHERE deleted_at IS NULL
    `,
    [start, end]
  );
  const row = result.rows[0] || {};

  return {
    parcels_logged: numberValue(row.parcels_logged),
    pending_collection: numberValue(row.pending_collection),
    collected_parcels: numberValue(row.collected_parcels),
    overdue_parcels: numberValue(row.overdue_parcels)
  };
}

async function getLatestLoggedParcelsForGuard() {
  const result = await pool.query(
    `
      SELECT
        p.parcel_id,
        p.tracking_number,
        p.status,
        (
          p.status IN ('PENDING', 'PENDING_COLLECTION')
          AND p.collection_deadline IS NOT NULL
          AND p.collection_deadline < NOW()
        ) AS is_overdue,
        u.full_unit_code AS unit_full_code,
        c.courier_name,
        c.courier_code,
        c.badge_color AS courier_badge_color,
        p.collection_deadline,
        p.created_at
      FROM parcels p
      LEFT JOIN units u ON u.unit_id = p.unit_id
      LEFT JOIN courier_companies c ON c.courier_id = p.courier_id
      WHERE p.deleted_at IS NULL
      ORDER BY p.created_at DESC
      LIMIT 5
    `
  );

  return result.rows.map(mapGuardParcelRow);
}

async function getPendingCollectionParcelsForGuard() {
  const result = await pool.query(
    `
      SELECT
        p.parcel_id,
        p.tracking_number,
        p.status,
        (
          p.status IN ('PENDING', 'PENDING_COLLECTION')
          AND p.collection_deadline IS NOT NULL
          AND p.collection_deadline < NOW()
        ) AS is_overdue,
        u.full_unit_code AS unit_full_code,
        c.courier_name,
        c.courier_code,
        c.badge_color AS courier_badge_color,
        p.collection_deadline,
        p.created_at
      FROM parcels p
      LEFT JOIN units u ON u.unit_id = p.unit_id
      LEFT JOIN courier_companies c ON c.courier_id = p.courier_id
      WHERE p.deleted_at IS NULL
        AND p.status IN ('PENDING', 'PENDING_COLLECTION')
      ORDER BY
        CASE
          WHEN p.collection_deadline IS NOT NULL AND p.collection_deadline < NOW() THEN 0
          ELSE 1
        END,
        p.collection_deadline ASC NULLS LAST,
        p.created_at DESC
      LIMIT 5
    `
  );

  return result.rows.map(mapGuardParcelRow);
}

async function getParcelRecordsForReport(config, parcelRoomId) {
  const params = [config.start, config.end];
  let roomFilter = "";
  if (parcelRoomId === "unassigned") roomFilter = "AND p.parcel_room_id IS NULL";
  else if (parcelRoomId) {
    params.push(parcelRoomId);
    roomFilter = "AND p.parcel_room_id = $3";
  }
  const result = await pool.query(
    `
      SELECT
        p.tracking_number,
        p.status,
        CASE
          WHEN p.status = 'COLLECTED' THEN 'Collected'
          WHEN p.status = 'CANCELLED' THEN 'Cancelled'
          WHEN p.status IN ('PENDING', 'PENDING_COLLECTION')
            AND p.collection_deadline IS NOT NULL
            AND p.collection_deadline < NOW()
            THEN 'Overdue'
          ELSE 'Pending Collection'
        END AS display_status,
        (
          p.status IN ('PENDING', 'PENDING_COLLECTION')
          AND p.collection_deadline IS NOT NULL
          AND p.collection_deadline < NOW()
        ) AS is_overdue,
        u.full_unit_code AS unit_full_code,
        c.courier_name,
        c.courier_code,
        room.name AS parcel_room_name,
        COALESCE(NULLIF(TRIM(CONCAT(registered.first_name, ' ', registered.last_name)), ''), registered.email) AS registered_by_name,
        registered.email AS registered_by_email,
        p.delivery_person_contact,
        p.parcel_photo_url,
        p.collection_deadline,
        p.created_at,
        p.updated_at
      FROM parcels p
      LEFT JOIN units u ON u.unit_id = p.unit_id
      LEFT JOIN courier_companies c ON c.courier_id = p.courier_id
      LEFT JOIN users registered ON registered.user_id = p.registered_by
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      WHERE p.deleted_at IS NULL
        AND p.created_at >= $1
        AND p.created_at < $2
        ${roomFilter}
      ORDER BY p.created_at DESC
    `,
    params
  );

  return result.rows.map((row) => ({
    tracking_number: row.tracking_number,
    status: row.status,
    display_status: row.display_status,
    is_overdue: Boolean(row.is_overdue),
    unit_full_code: row.unit_full_code,
    courier_name: row.courier_name,
    courier_code: row.courier_code,
    parcel_room_name: row.parcel_room_name || "Not Assigned",
    registered_by_name: row.registered_by_name,
    registered_by_email: row.registered_by_email,
    delivery_person_contact: row.delivery_person_contact,
    parcel_photo_url: row.parcel_photo_url,
    collection_deadline: formatDateTime(row.collection_deadline),
    created_at: formatDateTime(row.created_at),
    updated_at: formatDateTime(row.updated_at)
  }));
}

async function getUserAccountSummaryForReport(config) {
  const [summaryResult, trendResult] = await Promise.all([
    pool.query(
      `
        SELECT role, status, COUNT(*)::int AS total_count
        FROM users
        WHERE role IN ('SUPER_ADMIN', 'ADMIN', 'GUARD', 'RESIDENT')
        GROUP BY role, status
        ORDER BY role, status
      `
    ),
    pool.query(
      `
        SELECT to_char(date_trunc('month', created_at AT TIME ZONE '${BUSINESS_TIME_ZONE}'), 'YYYY-MM') AS account_creation_month,
               COUNT(*)::int AS new_account_count
        FROM users
        WHERE role IN ('ADMIN', 'GUARD', 'RESIDENT')
          AND created_at >= $1
          AND created_at < $2
        GROUP BY date_trunc('month', created_at AT TIME ZONE '${BUSINESS_TIME_ZONE}')
        ORDER BY date_trunc('month', created_at AT TIME ZONE '${BUSINESS_TIME_ZONE}')
      `,
      [config.start, config.end]
    )
  ]);

  return {
    roleStatusSummary: summaryResult.rows.map((row) => ({
      role: row.role,
      status: row.status,
      total_count: numberValue(row.total_count)
    })),
    accountCreationTrend: trendResult.rows.map((row) => ({
      account_creation_month: row.account_creation_month,
      new_account_count: numberValue(row.new_account_count)
    }))
  };
}

function buildDashboardSummaryCsv({ metadata, dashboard }) {
  const kpis = dashboard.kpis || {};
  const sections = [
    csvSection("Report Metadata", metadataRows(metadata)),
    csvSection("Dashboard Summary", [
      ["Metric", "Value"],
      ["Parcels Registered", numberValue(kpis.total_parcels?.value)],
      ["Pending Collection", numberValue(kpis.pending_collection?.value)],
      ["Collected Parcels", numberValue(kpis.collected?.value)],
      ["Overdue Parcels", numberValue(kpis.pending_collection?.overdue_count)],
      ["Active Issues", numberValue(kpis.open_disputes?.value)],
      ["Issue Data Available", kpis.open_disputes?.available === false ? "No" : "Yes"]
    ]),
    csvSection("Parcels Received Trend", [
      ["Label", "Parcels Received", "Collected Same Day"],
      ...(dashboard.parcel_trend || []).map((item) => [
        item.label,
        numberValue(item.parcels_received),
        numberValue(item.collected_same_day)
      ])
    ]),
    csvSection("Parcel Status Distribution", [
      ["Status", "Count", "Percentage"],
      ...(dashboard.status_distribution || []).map((item) => [
        item.status,
        numberValue(item.count),
        numberValue(item.percentage)
      ])
    ]),
    csvSection("Parcel Distribution by Room", [
      ["Parcel Room", "Pending Collection"],
      ...(dashboard.parcel_room_distribution || []).map((item) => [csvRoomName(item.parcel_room_name), item.count])
    ]),
    csvSection("System Summary", [
      ["Metric", "Value"],
      ["Active Users", numberValue(dashboard.system_summary?.active_users)],
      ["Guards", numberValue(dashboard.system_summary?.guards)],
      ["Residents", numberValue(dashboard.system_summary?.residents)],
      ["Units", numberValue(dashboard.system_summary?.units)],
      ["Towers", numberValue(dashboard.system_summary?.towers)]
    ]),
    csvSection("Issue Summary", dashboard.dispute_summary?.available
      ? [
          ["Status", "Count"],
          ...dashboard.dispute_summary.items.map((item) => [item.status, numberValue(item.count)])
        ]
      : [
          ["Message"],
          [dashboard.dispute_summary?.message || "Issue module is not implemented yet."]
        ]),
    csvSection("Recent Activity", [
      ["Message"],
      [dashboard.audit_log_summary?.message || "Audit Log module is not implemented yet."]
    ])
  ];

  return `${sections.join("\n")}\n`;
}

function buildParcelRecordsCsv({ metadata, records }) {
  return `${csvSection("Report Metadata", metadataRows(metadata))}\n${csvSection("Parcel Records", [
    [
      "Tracking Number",
      "Status",
      "Display Status",
      "Is Overdue",
      "Unit Full Code",
      "Courier Name",
      "Courier Code",
      "Registered By Name",
      "Registered By Email",
      "Delivery Person Contact",
      "Parcel Photo URL",
      "Collection Deadline",
      "Created At",
      "Updated At",
      "Parcel Room"
    ],
    ...records.map((record) => [
      record.tracking_number,
      record.status,
      record.display_status,
      record.is_overdue ? "Yes" : "No",
      record.unit_full_code,
      record.courier_name,
      record.courier_code,
      record.registered_by_name,
      record.registered_by_email,
      record.delivery_person_contact,
      record.parcel_photo_url,
      record.collection_deadline,
      record.created_at,
      record.updated_at,
      csvRoomName(record.parcel_room_name)
    ])
  ])}\n`;
}

function buildUserAccountSummaryCsv({ metadata, summary }) {
  return `${csvSection("Report Metadata", metadataRows(metadata))}\n${csvSection("Role And Status Summary", [
    ["Role", "Status", "Total Count"],
    ...summary.roleStatusSummary.map((item) => [item.role, item.status, item.total_count])
  ])}\n${csvSection("Account Creation Trend", [
    ["Account Creation Month", "New Account Count"],
    ...summary.accountCreationTrend.map((item) => [
      item.account_creation_month,
      item.new_account_count
    ])
  ])}\n`;
}

function addPdfHeader(doc, metadata) {
  doc.fontSize(18).fillColor("#0b2239").text(metadata.reportTitle);
  doc.moveDown(0.2);
  doc.fontSize(11).fillColor("#4f5b67").text(metadata.property);
  doc.moveDown(0.8);
  doc.fontSize(9).fillColor("#4f5b67");
  doc.text(`Generated at: ${metadata.generatedAt}`);
  doc.text(`Generated by: ${metadata.generatedBy}${metadata.generatedByEmail ? ` (${metadata.generatedByEmail})` : ""}`);
  doc.text(`Period: ${metadata.period}`);
  doc.text(`Range: ${metadata.rangeStart} to ${metadata.rangeEnd}`);
  doc.moveDown(1);
}

function ensurePdfSpace(doc, height = 90) {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
  }
}

function addPdfSectionTitle(doc, title) {

  ensurePdfSpace(doc, 45);

  doc.x = doc.page.margins.left;

  doc.moveDown(0.5);

  doc

    .font("Helvetica-Bold")

    .fontSize(13)

    .fillColor("#0b2239")

    .text(title, doc.page.margins.left, doc.y, {

      align: "left"

    });

  doc.font("Helvetica");

  doc.moveDown(0.25);

}
function addPdfRows(doc, headers, rows) {
  addPdfTable(doc, headers, rows);
}

function normalizeColumnWidths(widths, totalWidth) {
  if (!Array.isArray(widths) || widths.length === 0) {
    return null;
  }

  const sum = widths.reduce((total, width) => total + width, 0);

  if (sum <= totalWidth) {
    return widths;
  }

  return widths.map((width) => (width / sum) * totalWidth);
}

function addPdfTable(doc, headers, rows, options = {}) {
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const columnWidths =
    normalizeColumnWidths(options.widths, pageWidth) ||
    headers.map(() => pageWidth / Math.max(1, headers.length));
  const padding = options.padding ?? 5;
  const fontSize = options.fontSize ?? 8;
  const minHeight = options.minHeight ?? 22;
  const tableRows = [headers, ...rows];

  function rowHeight(values, isHeader) {
    doc.font(isHeader ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize);
    const contentHeight = values.reduce((height, value, index) => {
      const width = Math.max(18, columnWidths[index] - padding * 2);
      return Math.max(
        height,
        doc.heightOfString(String(value ?? ""), {
          width,
          lineGap: 1
        })
      );
    }, 0);

    return Math.max(minHeight, contentHeight + padding * 2);
  }

  tableRows.forEach((values, rowIndex) => {
    const isHeader = rowIndex === 0;
    const height = rowHeight(values, isHeader);

    ensurePdfSpace(doc, height + 8);

    const x = doc.page.margins.left;
    const y = doc.y;
    let cursorX = x;

    if (isHeader) {
      doc.rect(x, y, pageWidth, height).fill("#f3f6f9");
    }

    values.forEach((value, index) => {
      const width = columnWidths[index];

      doc
        .rect(cursorX, y, width, height)
        .strokeColor("#d8dde3")
        .lineWidth(0.5)
        .stroke();
      doc
        .font(isHeader ? "Helvetica-Bold" : "Helvetica")
        .fontSize(fontSize)
        .fillColor(isHeader ? "#0b2239" : "#2c3742")
        .text(String(value ?? ""), cursorX + padding, y + padding, {
          width: Math.max(18, width - padding * 2),
          lineGap: 1
        });

      cursorX += width;
    });

    doc.y = y + height;
  });

  doc.font("Helvetica");
  doc.moveDown(options.afterGap ?? 0.6);
}

function addPdfMetricCards(doc, rows) {
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 10;
  const cardWidth = (pageWidth - gap * 3) / 4;
  const cardHeight = 56;

  ensurePdfSpace(doc, cardHeight + 18);

  const y = doc.y;

  rows.forEach(([label, value], index) => {
    const x = doc.page.margins.left + index * (cardWidth + gap);

    doc.roundedRect(x, y, cardWidth, cardHeight, 8).fillAndStroke("#f8fafc", "#d8dde3");
    doc.fontSize(7).font("Helvetica-Bold").fillColor("#66717f").text(label, x + 9, y + 10, {
      width: cardWidth - 18,
      lineGap: 1
    });
    doc.fontSize(17).font("Helvetica-Bold").fillColor("#0b2239").text(String(value ?? 0), x + 9, y + 30, {
      width: cardWidth - 18
    });
  });

  doc.font("Helvetica");
  doc.y = y + cardHeight + 12;
}

function addPdfSystemCards(doc, rows) {
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 8;
  const columns = 5;
  const cardWidth = (pageWidth - gap * (columns - 1)) / columns;
  const cardHeight = 48;

  ensurePdfSpace(doc, cardHeight + 18);

  const y = doc.y;

  rows.forEach(([label, value], index) => {
    const x = doc.page.margins.left + index * (cardWidth + gap);

    doc.roundedRect(x, y, cardWidth, cardHeight, 7).fillAndStroke("#f8fafc", "#d8dde3");
    doc.fontSize(7).font("Helvetica-Bold").fillColor("#66717f").text(label, x + 7, y + 9, {
      width: cardWidth - 14
    });
    doc.fontSize(15).font("Helvetica-Bold").fillColor("#0b2239").text(String(value ?? 0), x + 7, y + 27, {
      width: cardWidth - 14
    });
  });

  doc.font("Helvetica");
  doc.y = y + cardHeight + 12;
}

function addPdfBars(doc, rows, labelKey, valueKey) {
  const maxValue = Math.max(1, ...rows.map((row) => numberValue(row[valueKey])));

  rows.forEach((row) => {
    ensurePdfSpace(doc, 28);
    const value = numberValue(row[valueKey]);
    const barWidth = Math.round((value / maxValue) * 180);
    const y = doc.y + 3;
    doc.fontSize(8).fillColor("#2c3742").text(`${row[labelKey]} (${value})`, doc.x, doc.y, { width: 170 });
    doc.rect(doc.x + 180, y, 180, 8).fill("#edf0f2");
    doc.rect(doc.x + 180, y, barWidth, 8).fill("#0b2239");
    doc.moveDown(0.7);
  });
}

function drawEmptyChartMessage(doc, x, y, width, height, message) {
  doc
    .roundedRect(x, y, width, height, 8)
    .fillAndStroke("#f8fafc", "#d8dde3")
    .fontSize(9)
    .fillColor("#66717f")
    .text(message, x, y + height / 2 - 6, {
      width,
      align: "center"
    });
}

function addPdfLineChart(doc, trend = []) {
  const rows = trend.map((item) => ({
    label: item.label,
    parcelsReceived: numberValue(item.parcels_received),
    collectedSameDay: numberValue(item.collected_same_day)
  }));
  const chartHeight = 210;

  ensurePdfSpace(doc, chartHeight + 24);

  const chartWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const x = doc.page.margins.left;
  const y = doc.y;
  const padding = { top: 18, right: 18, bottom: 38, left: 34 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...rows.flatMap((row) => [row.parcelsReceived, row.collectedSameDay]));
  const yMax = Math.ceil(maxValue);
  const tickCount = Math.min(4, Math.max(1, yMax));

  if (rows.length === 0) {
    drawEmptyChartMessage(doc, x, y, chartWidth, chartHeight, "No parcel trend data available for this period.");
    doc.y = y + chartHeight + 12;
    return;
  }

  doc.roundedRect(x, y, chartWidth, chartHeight, 8).fillAndStroke("#ffffff", "#d8dde3");

  for (let index = 0; index <= tickCount; index += 1) {
    const ratio = index / tickCount;
    const gridY = y + padding.top + plotHeight - ratio * plotHeight;
    const labelValue = Math.round(ratio * yMax);

    doc
      .strokeColor("#dce3ea")
      .lineWidth(0.7)
      .dash(3, { space: 4 })
      .moveTo(x + padding.left, gridY)
      .lineTo(x + chartWidth - padding.right, gridY)
      .stroke()
      .undash();
    doc.fontSize(7).fillColor("#77818d").text(String(labelValue), x + 8, gridY - 4, { width: 20, align: "right" });
  }

  function point(row, index, key) {
    const pointX = x + padding.left + (rows.length <= 1 ? plotWidth / 2 : (index / (rows.length - 1)) * plotWidth);
    const pointY = y + padding.top + plotHeight - (row[key] / yMax) * plotHeight;
    return { x: pointX, y: pointY };
  }

  function drawLine(key, color, dashed = false) {
    doc.strokeColor(color).lineWidth(2);

    if (dashed) {
      doc.dash(5, { space: 4 });
    }

    rows.forEach((row, index) => {
      const current = point(row, index, key);
      if (index === 0) {
        doc.moveTo(current.x, current.y);
      } else {
        doc.lineTo(current.x, current.y);
      }
    });
    doc.stroke().undash();

    rows.forEach((row, index) => {
      const current = point(row, index, key);
      doc.circle(current.x, current.y, 2.6).fillAndStroke("#ffffff", color);
    });
  }

  drawLine("parcelsReceived", "#0b2239");
  drawLine("collectedSameDay", "#2ca866", true);

  const labelEvery = Math.max(1, Math.ceil(rows.length / 6));
  rows.forEach((row, index) => {
    if (index % labelEvery !== 0 && index !== rows.length - 1) {
      return;
    }

    const current = point(row, index, "parcelsReceived");
    doc.fontSize(7).fillColor("#66717f").text(row.label, current.x - 35, y + chartHeight - 26, {
      width: 70,
      align: "center"
    });
  });

  const legendY = y + chartHeight - 12;
  doc.strokeColor("#0b2239").lineWidth(2).moveTo(x + 12, legendY).lineTo(x + 34, legendY).stroke();
  doc.fontSize(8).fillColor("#4f5b67").text("Parcels Received", x + 40, legendY - 5);
  doc.strokeColor("#2ca866").lineWidth(2).dash(5, { space: 4 }).moveTo(x + 150, legendY).lineTo(x + 172, legendY).stroke().undash();
  doc.fontSize(8).fillColor("#4f5b67").text("Collected Same Day", x + 178, legendY - 5);

  doc.y = y + chartHeight + 12;
}

function polarPoint(centerX, centerY, radius, angleDegrees) {
  const angle = ((angleDegrees - 90) * Math.PI) / 180;

  return {
    x: centerX + radius * Math.cos(angle),
    y: centerY + radius * Math.sin(angle)
  };
}

function donutSegmentPath(centerX, centerY, outerRadius, innerRadius, startAngle, endAngle) {
  const outerStart = polarPoint(centerX, centerY, outerRadius, startAngle);
  const outerEnd = polarPoint(centerX, centerY, outerRadius, endAngle);
  const innerEnd = polarPoint(centerX, centerY, innerRadius, endAngle);
  const innerStart = polarPoint(centerX, centerY, innerRadius, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    "Z"
  ].join(" ");
}

function addPdfDonutChart(doc, distribution = []) {
  const rows = distribution.filter((item) => ["Pending Collection", "Overdue", "Collected"].includes(item.status));
  const total = rows.reduce((sum, item) => sum + numberValue(item.count), 0);
  const chartHeight = 170;

  ensurePdfSpace(doc, chartHeight + 24);

  const chartWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const x = doc.page.margins.left;
  const y = doc.y;
  const centerX = x + 88;
  const centerY = y + 82;
  const radius = 50;
  const lineWidth = 22;
  const outerRadius = radius + lineWidth / 2;
  const innerRadius = radius - lineWidth / 2;
  const colors = {
    "Pending Collection": "#f0a51a",
    Overdue: "#d64545",
    Collected: "#2ca866"
  };

  doc.roundedRect(x, y, chartWidth, chartHeight, 8).fillAndStroke("#ffffff", "#d8dde3");
  doc.circle(centerX, centerY, radius).lineWidth(lineWidth).strokeColor("#edf0f2").stroke();

  if (total === 0) {
    doc.fontSize(8).fillColor("#66717f").text("Total", centerX - 30, centerY - 18, { width: 60, align: "center" });
    doc.fontSize(16).fillColor("#0b2239").text("0", centerX - 30, centerY - 5, { width: 60, align: "center" });
    doc.fontSize(8).fillColor("#66717f").text("parcels", centerX - 30, centerY + 16, { width: 60, align: "center" });
  } else {
    let startAngle = -90;
    const nonZeroRows = rows.filter((row) => numberValue(row.count) > 0);

    if (nonZeroRows.length === 1) {
      doc
        .circle(centerX, centerY, outerRadius)
        .fill(colors[nonZeroRows[0].status] || "#88919b");
      doc.circle(centerX, centerY, innerRadius).fill("#ffffff");
    } else {
      rows.forEach((row) => {
        const count = numberValue(row.count);
        const angle = (count / total) * 360;
        const endAngle = startAngle + angle;

        if (count > 0) {
          doc
            .path(donutSegmentPath(centerX, centerY, outerRadius, innerRadius, startAngle, endAngle))
            .fill(colors[row.status] || "#88919b");
        }

        startAngle = endAngle;
      });
    }

    doc.fontSize(8).fillColor("#66717f").text("Total", centerX - 30, centerY - 18, { width: 60, align: "center" });
    doc.fontSize(16).fillColor("#0b2239").text(String(total), centerX - 30, centerY - 5, { width: 60, align: "center" });
    doc.fontSize(8).fillColor("#66717f").text("parcels", centerX - 30, centerY + 16, { width: 60, align: "center" });
  }

  const legendX = x + 185;
  let legendY = y + 38;
  rows.forEach((row) => {
    const count = numberValue(row.count);
    const percentage = total === 0 ? 0 : Number(((count / total) * 100).toFixed(1));

    doc.roundedRect(legendX, legendY + 2, 9, 9, 2).fill(colors[row.status] || "#88919b");
    doc.fontSize(9).fillColor("#0b2239").text(row.status, legendX + 16, legendY, { continued: false });
    doc.fontSize(8).fillColor("#66717f").text(`${count} parcels (${percentage}%)`, legendX + 16, legendY + 12);
    legendY += 34;
  });

  doc.y = y + chartHeight + 12;
}

function buildPdfBuffer(render) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 42, size: "A4", bufferPages: true });
    const chunks = [];

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    render(doc);
    const pageCount = doc.bufferedPageRange().count;

    for (let index = 0; index < pageCount; index += 1) {
      doc.switchToPage(index);
      doc
        .fontSize(8)
        .fillColor("#88919b")
        .text(`Parcel Nexus · Page ${index + 1} of ${pageCount}`, 42, doc.page.height - 34, {
          align: "center",
          lineBreak: false
        });
    }

    doc.end();
  });
}

function buildDashboardSummaryPdf({ metadata, dashboard }) {
  return buildPdfBuffer((doc) => {
    addPdfHeader(doc, metadata);
    const kpis = dashboard.kpis || {};

    addPdfSectionTitle(doc, "Dashboard Summary");
    addPdfMetricCards(doc, [
      ["Parcels Registered", numberValue(kpis.total_parcels?.value)],
      ["Pending Collection", numberValue(kpis.pending_collection?.value)],
      ["Collected Parcels", numberValue(kpis.collected?.value)],
      ["Active Issues", numberValue(kpis.open_disputes?.value)]
    ]);

    addPdfSectionTitle(doc, "Parcels Received Trend");
    addPdfLineChart(doc, dashboard.parcel_trend || []);

    ensurePdfSpace(doc, 245);
    addPdfSectionTitle(doc, "Parcel Status Distribution");
    addPdfDonutChart(doc, dashboard.status_distribution || []);
    addPdfTable(doc, ["Status", "Count", "Percentage"], (dashboard.status_distribution || [])
      .filter((item) => ["Pending Collection", "Overdue", "Collected"].includes(item.status))
      .map((item) => [
        item.status,
        numberValue(item.count),
        `${numberValue(item.percentage)}%`
      ]), { widths: [230, 90, 120] });

    ensurePdfSpace(doc, 95);
    addPdfSectionTitle(doc, "Parcel Distribution by Room");
    addPdfTable(doc, ["Parcel Room", "Pending Collection"], (dashboard.parcel_room_distribution || [])
      .map((item) => [item.parcel_room_name, item.count]));

    ensurePdfSpace(doc, 95);
    addPdfSectionTitle(doc, "System Summary");
    addPdfSystemCards(doc, [
      ["Active Users", numberValue(dashboard.system_summary?.active_users)],
      ["Guards", numberValue(dashboard.system_summary?.guards)],
      ["Residents", numberValue(dashboard.system_summary?.residents)],
      ["Units", numberValue(dashboard.system_summary?.units)],
      ["Towers", numberValue(dashboard.system_summary?.towers)]
    ]);

    addPdfSectionTitle(doc, "Issue Summary");
    if (dashboard.dispute_summary?.available) {
      addPdfTable(doc, ["Status", "Count"], dashboard.dispute_summary.items.map((item) => [
        item.status,
        numberValue(item.count)
      ]), { widths: [260, 100] });
    } else {
      doc.fontSize(9).fillColor("#4f5b67").text(dashboard.dispute_summary?.message || "Issue module is not implemented yet.");
    }

    ensurePdfSpace(doc, 70);
    addPdfSectionTitle(doc, "Recent Activity");
    doc
      .fontSize(9)
      .fillColor("#4f5b67")
      .text(dashboard.audit_log_summary?.message || "Audit Log module is not implemented yet.");
  });
}

function buildParcelRecordsPdf({ metadata, records }) {
  return buildPdfBuffer((doc) => {
    addPdfHeader(doc, metadata);
    addPdfSectionTitle(doc, "Parcel Records");
    addPdfRows(doc, ["Tracking", "Unit", "Courier", "Status", "Registered At", "Parcel Room"], records.map((record) => [
      record.tracking_number,
      record.unit_full_code,
      record.courier_name,
      record.display_status,
      record.created_at,
      record.parcel_room_name
    ]));

    if (records.length === 0) {
      doc.fontSize(9).fillColor("#4f5b67").text("No parcel records found for this period.");
    }
  });
}

function buildUserAccountSummaryPdf({ metadata, summary }) {
  return buildPdfBuffer((doc) => {
    addPdfHeader(doc, metadata);
    addPdfSectionTitle(doc, "Role And Status Summary");
    addPdfRows(doc, ["Role", "Status", "Total Count"], summary.roleStatusSummary.map((item) => [
      item.role,
      item.status,
      item.total_count
    ]));

    addPdfSectionTitle(doc, "Account Creation Trend");
    addPdfRows(doc, ["Month", "New Accounts"], summary.accountCreationTrend.map((item) => [
      item.account_creation_month,
      item.new_account_count
    ]));
  });
}

function buildReportFilename({ reportType, format, period, startDate }) {
  const datePart = startDate || malaysiaDateInput();
  return `parcel-nexus-${reportSlug(reportType)}-${period}-${datePart}.${format}`;
}

async function buildReportContent({ reportType, format, config, metadata, requester, parcelRoomId }) {
  if (reportType === "dashboard_summary") {
    const dashboard = await getAdminDashboard({
      requester,
      period: config.period,
      startDate: metadata.requestedStartDate
    });

    if (dashboard.error) {
      return dashboard;
    }

    return {
      content: format === "csv"
        ? buildDashboardSummaryCsv({ metadata, dashboard })
        : await buildDashboardSummaryPdf({ metadata, dashboard })
    };
  }

  if (reportType === "parcel_records") {
    const records = await getParcelRecordsForReport(config, parcelRoomId);

    return {
      content: format === "csv"
        ? buildParcelRecordsCsv({ metadata, records })
        : await buildParcelRecordsPdf({ metadata, records })
    };
  }

  const summary = await getUserAccountSummaryForReport(config);

  return {
    content: format === "csv"
      ? buildUserAccountSummaryCsv({ metadata, summary })
      : await buildUserAccountSummaryPdf({ metadata, summary })
  };
}

export async function getAdminDashboard({ requester, period = "day", startDate }) {
  if (requester.role !== "ADMIN") {
    return { error: "FORBIDDEN" };
  }

  const normalizedPeriod = String(period || "day").trim().toLowerCase();

  if (!VALID_PERIODS.includes(normalizedPeriod)) {
    return { error: "INVALID_PERIOD" };
  }

  const config = getPeriodConfig(normalizedPeriod, { startDate });

  if (config.error) {
    return { error: config.error };
  }
  const [totalParcels, previousTotalParcels, collected, previousCollected, pendingData] = await Promise.all([
    getRangeParcelCount(config),
    getRangeParcelCount({
      start: config.previousStart,
      end: config.previousEnd
    }),
    getRangeCollectedCount(config),
    getRangeCollectedCount({
      start: config.previousStart,
      end: config.previousEnd
    }),
    getCurrentPendingAndOverdue()
  ]);
  const [disputeData, parcelTrend, statusDistribution, systemSummary] = await Promise.all([
    getDisputeKpi({
      start: config.start,
      end: config.end,
      previousStart: config.previousStart,
      previousEnd: config.previousEnd,
      comparisonLabel: config.comparisonLabel
    }),
    getParcelTrend(config),
    getStatusDistribution(),
    getSystemSummary()
  ]);
  const auditLogSummary = getAuditLogSummary();

  return {
    period: config.period,
    range: {
      label: config.label,
      start: toIso(config.start),
      end: toIso(config.end)
    },
    comparison_range: {
      start: toIso(config.previousStart),
      end: toIso(config.previousEnd)
    },
    kpis: {
      total_parcels: {
        label: "Parcels Registered",
        value: totalParcels,
        comparison_label: config.comparisonLabel,
        comparison_value: previousTotalParcels,
        change_percent: calculateChangePercent(totalParcels, previousTotalParcels)
      },
      pending_collection: {
        label: "Pending Collection",
        value: pendingData.pendingCollection,
        overdue_count: pendingData.overdueCount,
        comparison_label: config.comparisonLabel,
        comparison_value: null,
        change_percent: null,
        message: "Pending collection is a current operational count, not a historical snapshot."
      },
      collected: {
        label: "Collected Parcels",
        value: collected,
        comparison_label: config.comparisonLabel,
        comparison_value: previousCollected,
        change_percent: calculateChangePercent(collected, previousCollected)
      },
      open_disputes: disputeData.kpi
    },
    alert:
      pendingData.overdueCount > 0
        ? {
            type: "overdue",
            overdue_count: pendingData.overdueCount,
            message:
              pendingData.overdueCount === 1
                ? "1 parcel is overdue."
                : `${pendingData.overdueCount} parcels are overdue.`
          }
        : {
            type: "none",
            overdue_count: 0,
            message: ""
          },
    parcel_trend: parcelTrend,
    status_distribution: statusDistribution,
    parcel_room_distribution: pendingData.roomDistribution,
    dispute_summary: disputeData.summary,
    system_summary: systemSummary,
    audit_log_summary: auditLogSummary,
    recent_activity: []
  };
}

export async function getGuardDashboard({ requester, period = "today", startDate, filters = {} }) {
  if (requester.role !== "GUARD") {
    return { error: "GUARD_FORBIDDEN" };
  }

  const normalizedPeriod = String(period || "today").trim().toLowerCase();
  const config = getGuardPeriodConfig(normalizedPeriod, { startDate });

  if (config.error) {
    return { error: config.error };
  }

  const operations = await getGuardOperations({ requester, filters });
  if (operations.error) return operations;

  const [summary, latestLoggedParcels, pendingCollectionParcels, pendingData] = await Promise.all([
    getGuardSummary(config),
    getLatestLoggedParcelsForGuard(),
    getPendingCollectionParcelsForGuard(),
    getCurrentPendingAndOverdue()
  ]);
  summary.pending_collection = pendingData.pendingCollection;
  summary.overdue_parcels = pendingData.overdueCount;
  summary.overdue_over_60_days = pendingData.overdueOver60Days;
  const overdueCount = numberValue(summary.overdue_parcels);

  return {
    ...operations,
    guard: {
      name: displayUserName(requester),
      email: requester.email
    },
    period: {
      selected: config.selected,
      start: toIso(config.start),
      end: toIso(config.end),
      label: config.label
    },
    summary,
    parcel_room_distribution: pendingData.roomDistribution,
    alert:
      overdueCount > 0
        ? {
            type: "overdue",
            count: overdueCount,
            message: overdueCount === 1 ? "1 parcel is overdue." : `${overdueCount} parcels are overdue.`
          }
        : {
            type: "none",
            count: 0,
            message: ""
          },
    latest_logged_parcels: latestLoggedParcels,
    pending_collection_parcels: pendingCollectionParcels,
    dispute_summary: {
      available: true,
      open: operations.disputes.open,
      my_review: operations.disputes.my_review
    }
  };
}

export async function generateAdminReport({
  requester,
  reportType,
  format,
  period = "day",
  startDate,
  parcelRoomId
}) {
  if (requester.role !== "ADMIN") {
    return { error: "FORBIDDEN" };
  }

  const normalizedReportType = String(reportType || "").trim().toLowerCase();
  const normalizedFormat = String(format || "").trim().toLowerCase();
  const normalizedPeriod = String(period || "day").trim().toLowerCase();

  if (!VALID_REPORT_TYPES.includes(normalizedReportType)) {
    return { error: "INVALID_REPORT_TYPE" };
  }

  if (parcelRoomId !== undefined && parcelRoomId !== "") {
    if (normalizedReportType !== "parcel_records") return { error: "ROOM_FILTER_NOT_APPLICABLE" };
    if (parcelRoomId !== "unassigned") {
      const validation = validateParcelRoomId(parcelRoomId);
      if (validation.error) return { error: "INVALID_PARCEL_ROOM_ID" };
      parcelRoomId = validation.parcelRoomId;
    }
  }

  if (!VALID_REPORT_FORMATS.includes(normalizedFormat)) {
    return { error: "INVALID_FORMAT" };
  }

  if (!VALID_PERIODS.includes(normalizedPeriod)) {
    return { error: "INVALID_PERIOD" };
  }

  const config = getPeriodConfig(normalizedPeriod, { startDate });

  if (config.error) {
    return { error: config.error };
  }

  const { name: condominiumName } = await readCondominiumInformation();
  const metadata = createMetadata({
    reportType: normalizedReportType,
    format: normalizedFormat,
    config,
    requester,
    startDate,
    condominiumName
  });
  const reportContent = await buildReportContent({
    reportType: normalizedReportType,
    format: normalizedFormat,
    config,
    metadata,
    requester,
    parcelRoomId
  });

  if (reportContent.error) {
    return reportContent;
  }

  return {
    filename: buildReportFilename({
      reportType: normalizedReportType,
      format: normalizedFormat,
      period: normalizedPeriod,
      startDate
    }),
    contentType:
      normalizedFormat === "csv"
        ? "text/csv; charset=utf-8"
        : "application/pdf",
    exportDetails: { dataset: `${titleCaseReportType(normalizedReportType)} Report`, format: normalizedFormat.toUpperCase(),
      filters: [`${malaysiaDate(config.start)} to ${malaysiaDate(new Date(config.end.getTime() - 1))}`] },
    content: reportContent.content
  };
}
