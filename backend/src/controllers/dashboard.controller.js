import {
  generateAdminReport,
  getAdminDashboard,
  getGuardDashboard
} from "../services/dashboard.service.js";
import { recordExportAudit } from '../services/dataExportAudit.service.js';

function dashboardErrorResponse(error) {
  const responses = {
    FORBIDDEN: [403, "Only Admin can access the admin dashboard."],
    INVALID_PERIOD: [400, "Period must be day, week, or month."],
    INVALID_GUARD_PERIOD: [400, "Period must be today, week, or month."],
    INVALID_START_DATE: [400, "Start date must use YYYY-MM-DD format."],
    INVALID_REPORT_TYPE: [400, "Report type must be dashboard_summary, parcel_records, or user_account_summary."],
    INVALID_FORMAT: [400, "Format must be csv or pdf."],
    PARCEL_RECORDS_CSV_RETIRED: [410, "Export parcel CSV files from the Parcels page."],
    INVALID_PARCEL_ROOM_ID: [400, "Parcel room ID must be a valid UUID or unassigned."],
    ROOM_NOT_FOUND: [404, "Parcel room was not found."],
    INVALID_PRIORITY_FILTER: [400, "Priority filter must be MY_REVIEW or OPEN."],
    INVALID_PAGE: [400, "Priority page must be an integer between 1 and 100000."],
    ROOM_FILTER_NOT_APPLICABLE: [400, "Parcel Room filtering is available for parcel records reports only."],
    GUARD_FORBIDDEN: [403, "Only Guard can access the guard dashboard."]
  };

  const [status, message] = responses[error] || [500, "Unable to load dashboard data."];
  return { status, body: { message } };
}

export async function getAdminDashboardData(req, res) {
  const result = await getAdminDashboard({
    requester: req.user,
    period: req.query.period || "day",
    startDate: req.query.start_date
  });

  if (result.error) {
    const response = dashboardErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getGuardDashboardData(req, res) {
  const result = await getGuardDashboard({
    requester: req.user,
    period: req.query.period || "today",
    startDate: req.query.start_date,
    filters: req.query
  });

  if (result.error) {
    const response = dashboardErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function exportAdminReport(req, res) {
  const result = await generateAdminReport({
    requester: req.user,
    reportType: req.query.report_type,
    format: req.query.format,
    period: req.query.period || "day",
    startDate: req.query.start_date,
    parcelRoomId: req.query.parcel_room_id
  });

  if (result.error) {
    const response = dashboardErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  await recordExportAudit(req.user, { ...result.exportDetails, filename: result.filename });
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", result.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  return res.send(result.content);
}
