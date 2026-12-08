import { exportAuditLogsCsv, listAuditLogs } from "../services/audit.service.js";
import { malaysiaDate } from '../utils/adminOperations.js';
import { readCondominiumInformation } from '../services/condominiumInformation.service.js';
import { condominiumFilenamePrefix } from '../utils/condominiumInformation.js';
import { recordExportAudit } from '../services/dataExportAudit.service.js';

function errorResponse(error) {
  const responses = {
    FORBIDDEN: [403, "You do not have permission to access the Audit Trail."],
    EXPORT_FORBIDDEN: [403, "Only Admin and Super Admin users can export the Audit Trail."],
    INVALID_DATE: [400, "Choose a valid start and end date in chronological order."],
    INVALID_ACTION: [400, "One or more audit actions are invalid."],
    INVALID_ROLE: [400, "Audit role filter is invalid."]
  };
  const [status, message] = responses[error] || [500, "Unable to complete Audit Trail request."];
  return { status, message };
}

export async function getAuditLogs(req, res) {
  const result = await listAuditLogs({ requester: req.user, filters: req.query });
  if (result.error) {
    const response = errorResponse(result.error);
    return res.status(response.status).json({ message: response.message });
  }
  return res.json(result);
}

export async function exportAuditLogs(req, res) {
  const result = await exportAuditLogsCsv({ requester: req.user, filters: req.query });
  if (result.error) {
    const response = errorResponse(result.error);
    return res.status(response.status).json({ message: response.message });
  }
  const date = malaysiaDate();
  const filters = req.query;
  const rawActions = filters.action ?? filters.actions;
  const actions = [...new Set((Array.isArray(rawActions) ? rawActions : rawActions ? [rawActions] : [])
    .flatMap(value => String(value).split(',')).map(value => value.trim()).filter(Boolean))];
  const role = String(filters.role || '').trim().toUpperCase().replaceAll(' ', '_');
  const labels = [filters.date || (filters.from && filters.to && `${filters.from} to ${filters.to}`), !['', 'ALL', 'ALL_ROLES'].includes(role) && role.replaceAll('_', ' '), ...actions,
    String(filters.search || '').trim() && `Search ${String(filters.search).trim().slice(0, 120)}`]
    .filter(Boolean).map(value => String(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/\s+/g, ' ').trim());
  const applied = labels.join('_').slice(0, 150).replace(/[.\s]+$/g, '');
  const { name } = await readCondominiumInformation();
  const filename = `${condominiumFilenamePrefix(name)}_Audit Log${applied ? '_' + applied : ''}_${date}.csv`;
  await recordExportAudit(req.user, { dataset: 'Audit Trail', format: 'CSV', filename, filters: labels, recordCount: result.count });
  const fallback = filename.replace(/[^\x20-\x7e]/g, '-');
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  return res.send(`\uFEFF${result.csv}`);
}
