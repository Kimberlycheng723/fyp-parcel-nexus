import { pool } from '../db/pool.js';
import { AUDIT_ACTIONS, recordAuditLog } from './audit.service.js';
import { validateCondominiumInformation } from '../utils/condominiumInformation.js';

export async function readCondominiumInformation(client = pool) {
  const { rows } = await client.query(`SELECT c.*, NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), '') AS updated_by_name
    FROM condominium_information c LEFT JOIN users u ON u.user_id=c.updated_by WHERE c.id=TRUE`);
  if (!rows[0]) throw new Error('Condominium information is not initialized.');
  return rows[0];
}

export async function saveCondominiumInformation(requester, input) {
  if (requester?.role !== 'ADMIN') return { error: 'Access denied.', status: 403 };
  const checked = validateCondominiumInformation(input);
  if (checked.error) return checked;
  const next = checked.value;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prior = (await client.query('SELECT * FROM condominium_information WHERE id=TRUE FOR UPDATE')).rows[0];
    if (prior.version !== next.version) {
      await client.query('ROLLBACK');
      return { error: 'Another Admin updated this information. Reload it before saving your changes.', status: 409 };
    }
    const changes = {};
    for (const field of ['name', 'management_email']) {
      if (prior[field] !== next[field]) changes[field] = { before: prior[field], after: next[field] };
    }
    if (Object.keys(changes).length) {
      await client.query(`UPDATE condominium_information SET name=$1, management_email=$2, version=version+1,
        updated_at=clock_timestamp(), updated_by=$3 WHERE id=TRUE`, [next.name, next.management_email, requester.user_id]);
      await recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.CONDOMINIUM_INFORMATION_UPDATED,
        entityType: 'SYSTEM_CONFIGURATION', entityReference: 'Condominium Information',
        description: 'Condominium name or public management email updated.', metadata: { changes } });
    }
    const information = await readCondominiumInformation(client);
    await client.query('COMMIT');
    return { information };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
