import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { pool } from '../src/db/pool.js';
import { demoTrackingNumber } from './replaceReportingDemo.mjs';

const tables = {
  parcels: 'parcel_id', disputes: 'dispute_id', collection_verification_evidence: 'evidence_id',
  collection_barcode_attempts: 'attempt_id', collection_parcel_requests: 'request_id',
  audit_logs: 'audit_log_id', notifications: 'notification_id',
  issue_drafts: 'user_id', parcel_registration_drafts: 'user_id'
};
const triggers = [['parcels', 'set_parcels_updated_at'], ['disputes', 'set_disputes_updated_at'],
  ['collection_verification_evidence', 'set_collection_evidence_updated_at'],
  ['collection_verification_evidence', 'protect_collection_evidence'], ['collection_barcode_attempts', 'protect_collection_attempts']];
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const db = await pool.connect();
try {
  assert.equal(process.env.NODE_ENV, 'development');
  assert.ok(['postgres', 'localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname));
  await db.query('BEGIN');
  await db.query("SET LOCAL lock_timeout='5s'");
  await db.query(`LOCK TABLE ${Object.keys(tables).sort().map(quote).join(',')} IN SHARE ROW EXCLUSIVE MODE`);
  const parcels = (await db.query(`SELECT p.parcel_id,p.tracking_number,c.courier_name,
      to_char(p.created_at AT TIME ZONE 'Asia/Kuala_Lumpur','YYYY-MM-DD') AS date
    FROM parcels p JOIN courier_companies c USING(courier_id)
    WHERE p.tracking_number ~ '^DEMO[0-9]{13}$' AND EXISTS(
      SELECT 1 FROM audit_logs a WHERE a.entity_type='PARCEL' AND a.entity_id=p.parcel_id
        AND a.metadata->>'dataset'='reporting-demo-2026-mar-oct')
    ORDER BY p.created_at,p.tracking_number`)).rows;
  const replacements = new Map(parcels.map(row => [row.tracking_number,
    demoTrackingNumber(row.courier_name, row.date, Number(row.tracking_number.slice(-5)))]));
  assert.equal(new Set(replacements.values()).size, replacements.size);
  const replace = value => {
    if (typeof value === 'string') return value.replace(/\bDEMO\d{13}\b/g, code => replacements.get(code) || code);
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]));
    return value;
  };
  const updates = [], backup = {};
  for (const [table, primaryKey] of Object.entries(tables)) {
    const scope = table === 'audit_logs' ? " WHERE entity_type IN ('PARCEL','COLLECTION','DISPUTE','ISSUE','INVESTIGATION')"
      : table === 'notifications' ? " WHERE type<>'NEW_DEVICE_SIGN_IN' AND (related_parcel_id IS NOT NULL OR related_dispute_id IS NOT NULL)" : '';
    const records = (await db.query(`SELECT to_jsonb(t) AS data FROM ${quote(table)} t${scope}`)).rows;
    for (const { data: before } of records) {
      const after = replace(before);
      const columns = Object.keys(before).filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
      if (!columns.length) continue;
      (backup[table] ||= []).push(before);
      updates.push({ table, primaryKey, id: before[primaryKey], columns, after });
    }
  }
  const backupDir = '/tmp/parcel-nexus-tracking-rename-' + Date.now();
  await mkdir(backupDir, { mode: 0o700 });
  await writeFile(backupDir + '/before.json', JSON.stringify(backup), { mode: 0o600, flag: 'wx' });
  for (const [table, trigger] of triggers) await db.query(`ALTER TABLE ${quote(table)} DISABLE TRIGGER ${quote(trigger)}`);
  for (const { table, primaryKey, id, columns, after } of updates) {
    await db.query(`UPDATE ${quote(table)} SET ${columns.map((column, index) => `${quote(column)}=$${index + 2}`).join(',')}
      WHERE ${quote(primaryKey)}=$1`, [id, ...columns.map(column => typeof after[column] === 'object' && after[column] !== null ? JSON.stringify(after[column]) : after[column])]);
  }
  for (const [table, trigger] of triggers) await db.query(`ALTER TABLE ${quote(table)} ENABLE TRIGGER ${quote(trigger)}`);
  const mismatches = (await db.query(`SELECT count(*)::int AS n FROM collection_verification_evidence e
    JOIN parcels p USING(parcel_id) WHERE e.registered_tracking_number<>p.tracking_number
      OR (e.barcode_status='MATCHED' AND e.scanned_tracking_number<>p.tracking_number)`)).rows[0].n;
  assert.equal(mismatches, 0);
  const counts = (await db.query(`SELECT (SELECT count(*)::int FROM parcels) AS parcels,
    (SELECT count(*)::int FROM disputes) AS issues,
    (SELECT count(*)::int FROM parcels WHERE tracking_number LIKE 'DEMO%') AS old_prefixes`)).rows[0];
  assert.equal(counts.old_prefixes, 0);
  await db.query('COMMIT');
  console.log(JSON.stringify({ renamed: replacements.size, updated_records: updates.length, ...counts, backup: backupDir + '/before.json' }));
} catch (error) { await db.query('ROLLBACK'); console.error(error); process.exitCode = 1; }
finally { db.release(); await pool.end(); }
