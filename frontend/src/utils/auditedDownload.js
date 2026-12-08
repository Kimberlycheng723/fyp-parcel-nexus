import { apiRequest } from '../services/api.js';

export async function downloadAuditedFile(blob, { dataset, filename, filters = [], recordCount, signal }) {
  await apiRequest('/audit-logs/data-export', {
    method: 'POST', signal, body: {
      dataset, filename,
      filters: filters.filter(Boolean).map(label => String(label).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 500)),
      ...(recordCount === undefined ? {} : { record_count: recordCount })
    }
  });
  if (signal?.aborted) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
