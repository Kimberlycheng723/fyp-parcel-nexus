import { pool } from '../db/pool.js';
import { AUDIT_ACTIONS, recordAuditLog } from './audit.service.js';
import { validateCollectionPolicy } from '../utils/collectionPolicy.js';

export async function readCollectionPolicy(client = pool) {
  const { rows } = await client.query(`SELECT p.*, NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), '') AS updated_by_name
    FROM collection_policy p LEFT JOIN users u ON u.user_id=p.updated_by WHERE p.id=TRUE`);
  if (!rows[0]) throw new Error('Collection policy is not initialized.');
  return rows[0];
}

export async function saveCollectionPolicy(requester, input) {
  if (requester?.role !== 'ADMIN') return { error: 'Access denied.', status: 403 };
  const checked = validateCollectionPolicy(input);
  if (checked.error) return { ...checked, status: 400 };
  const next = checked.value;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prior = (await client.query('SELECT * FROM collection_policy WHERE id=TRUE FOR UPDATE')).rows[0];
    if (prior.version !== next.version) {
      await client.query('ROLLBACK');
      return { error: 'Another Admin updated this policy. Reload it before saving your changes.', status: 409 };
    }
    const changes = {};
    for (const field of ['collection_days', 'reminder_days']) {
      if (JSON.stringify(prior[field]) !== JSON.stringify(next[field])) changes[field] = { before: prior[field], after: next[field] };
    }
    if (Object.keys(changes).length) {
      await client.query(`UPDATE collection_policy SET collection_days=$1, reminder_days=$2::jsonb,
        version=version+1, updated_at=clock_timestamp(), updated_by=$3 WHERE id=TRUE`,
      [next.collection_days, JSON.stringify(next.reminder_days), requester.user_id]);
      await recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.COLLECTION_POLICY_UPDATED,
        entityType: 'SYSTEM_CONFIGURATION', entityReference: 'Collection Policy',
        description: 'Collection period or overdue reminder schedule updated.',
        metadata: { changes, applies_to: 'New registrations and future deadline resets after unit reassignment or collection reversal' } });
    }
    const policy = await readCollectionPolicy(client);
    await client.query('COMMIT');
    return { policy };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
