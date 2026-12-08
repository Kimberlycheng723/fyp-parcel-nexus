import { pool } from '../db/pool.js';
import { AUDIT_ACTIONS, recordAuditLog } from './audit.service.js';
import { emitResidentAssistantChanged } from '../realtime/socket.js';

export async function readResidentAssistantSettings(client = pool) {
  const { rows } = await client.query(`SELECT s.*, NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), '') AS updated_by_name
    FROM resident_assistant_settings s LEFT JOIN users u ON u.user_id=s.updated_by WHERE s.id=TRUE`);
  if (!rows[0]) throw new Error('Resident assistant settings are not initialized.');
  return rows[0];
}

export async function saveResidentAssistantSettings(requester, input) {
  if (requester?.role !== 'ADMIN') return { error: 'Access denied.', status: 403 };
  if (typeof input?.enabled !== 'boolean') return { error: 'Enabled must be true or false.', status: 400 };
  if (!Number.isInteger(input.version) || input.version < 1) return { error: 'Reload the settings before saving.', status: 400 };
  const client = await pool.connect();
  let settings, changed;
  try {
    await client.query('BEGIN');
    const prior = (await client.query('SELECT * FROM resident_assistant_settings WHERE id=TRUE FOR UPDATE')).rows[0];
    if (prior.version !== input.version) {
      await client.query('ROLLBACK');
      return { error: 'Another Admin updated these settings. Reload them before saving your changes.', status: 409 };
    }
    changed = prior.enabled !== input.enabled;
    if (changed) {
      await client.query(`UPDATE resident_assistant_settings SET enabled=$1, version=version+1,
        updated_at=clock_timestamp(), updated_by=$2 WHERE id=TRUE`, [input.enabled, requester.user_id]);
      await recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.AI_ASSISTANT_SETTINGS_UPDATED,
        entityType: 'SYSTEM_CONFIGURATION', entityReference: 'Resident AI Assistant',
        description: `Resident AI Assistant ${input.enabled ? 'enabled' : 'disabled'}.`,
        metadata: { changes: { enabled: { before: prior.enabled, after: input.enabled } } } });
    }
    settings = await readResidentAssistantSettings(client);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  if (changed) emitResidentAssistantChanged(settings.enabled);
  return { settings };
}
