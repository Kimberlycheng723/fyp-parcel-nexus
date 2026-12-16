import { AUDIT_ACTIONS, recordAuditLog } from './audit.service.js';

const EXPORTS = new Map([
  ['Accounts', { format: 'CSV', roles: ['ADMIN', 'SUPER_ADMIN'] }],
  ['Parcels', { format: 'CSV', roles: ['ADMIN'] }],
  ['Issues', { format: 'CSV', roles: ['ADMIN', 'GUARD'] }],
  ['Management Summary', { format: 'PDF', roles: ['ADMIN'] }]
]);

export async function recordDataExport(requester, input) {
  const spec = EXPORTS.get(input?.dataset);
  if (!spec) return { status: 400, message: 'Invalid export type.' };
  if (!spec.roles.includes(requester?.role)) return { status: 403, message: 'You cannot export this dataset.' };
  const { filename, filters, record_count: count } = input;
  if (typeof filename !== 'string' || filename.length > 500 || /[<>:"/\\|?*\x00-\x1f\x7f]/.test(filename)
    || !filename.toLowerCase().endsWith('.' + spec.format.toLowerCase())
    || !Array.isArray(filters) || filters.length > 12
    || filters.some(label => typeof label !== 'string' || label.length > 500 || /[\x00-\x1f\x7f]/.test(label))
    || (spec.format === 'CSV' ? !Number.isSafeInteger(count) || count < 1 : count !== undefined)) {
    return { status: 400, message: 'Invalid export details.' };
  }
  await recordExportAudit(requester, { dataset: input.dataset, format: spec.format, filename, filters, recordCount: count });
  return { status: 204 };
}

// Server-generated attachments have trusted metadata and don't use the client export endpoint.
export function recordExportAudit(requester, { dataset, format, filename, filters = [], recordCount }) {
  return recordAuditLog({ actor: requester, action: AUDIT_ACTIONS.DATA_EXPORTED,
    entityType: 'DATA_EXPORT', entityReference: dataset,
    description: `${dataset} export prepared for download.`, metadata: { dataset, format, filename,
      filters: filters.filter(Boolean), ...(recordCount === undefined ? {} : { record_count: recordCount }) } });
}
