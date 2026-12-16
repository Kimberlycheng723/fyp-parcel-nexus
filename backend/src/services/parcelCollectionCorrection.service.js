import { AUDIT_ACTIONS, recordAuditLog } from './audit.service.js';
import { readCollectionPolicy } from './collectionPolicy.service.js';

export function validateCollectionCorrection(parcel, status, reason) {
  if (status !== 'PENDING_COLLECTION') return { error: 'COLLECTION_STATUS_RESTRICTED' };
  if (parcel.status !== 'COLLECTED') return { error: 'PARCEL_NOT_COLLECTED' };
  if (typeof reason !== 'string' || !reason.trim()) return { error: 'COLLECTION_CORRECTION_REASON_REQUIRED' };
  if (reason.trim().length > 500) return { error: 'COLLECTION_CORRECTION_REASON_TOO_LONG' };
  return { reason: reason.trim() };
}

// The caller holds the parcel row lock. Completed sessions/evidence stay immutable.
export async function correctParcelCollection(client, requester, parcel, reason) {
  const { rows } = await client.query(`SELECT c.collection_id, c.resident_id, COALESCE(s.guard_id,c.verified_by) AS verified_by,
      COALESCE(s.completed_at,c.collected_at) AS completed_at, s.unit_reference, e.photo_filename, e.photo_mime_type,
      e.photo_uploaded_at, COALESCE(NULLIF(CONCAT_WS(' ',r.first_name,r.last_name),''),u.full_unit_code,'Resident') AS collected_by,
      NULLIF(CONCAT_WS(' ',g.first_name,g.last_name),'') AS verified_by_name
    FROM parcel_collections c JOIN parcel_collection_items i USING(collection_id)
    LEFT JOIN collection_verification_sessions s ON s.collection_id=c.collection_id AND s.status='COMPLETED'
    LEFT JOIN collection_verification_evidence e ON e.session_id=s.session_id AND e.parcel_id=i.parcel_id AND e.included
    LEFT JOIN users r ON r.user_id=c.resident_id LEFT JOIN units u ON u.unit_id=r.unit_id
    LEFT JOIN users g ON g.user_id=COALESCE(s.guard_id,c.verified_by)
    WHERE i.parcel_id=$1 AND c.collection_status='USED'
      AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_type='PARCEL' AND a.entity_id=$1
        AND a.action='Parcel Collection Corrected' AND a.metadata->'previous_collection'->>'collection_id'=c.collection_id::text)
    ORDER BY COALESCE(s.completed_at,c.collected_at) DESC NULLS LAST,c.collection_id DESC LIMIT 1`, [parcel.parcel_id]);
  const collection = rows[0];
  const previous = {
    collected_at: parcel.collected_at || collection?.completed_at ? new Date(parcel.collected_at || collection.completed_at).toISOString() : null,
    unit: collection?.unit_reference || parcel.full_unit_code || null,
    collection_id: collection?.collection_id || null,
    resident_id: collection?.resident_id || null,
    collected_by: collection?.collected_by || 'Not recorded',
    verified_by: collection?.verified_by || null,
    verified_by_name: collection?.verified_by_name || null,
    photo_filename: collection?.photo_filename || null,
    photo_mime_type: collection?.photo_mime_type || null,
    photo_uploaded_at: collection?.photo_uploaded_at ? new Date(collection.photo_uploaded_at).toISOString() : null
  };
  const policy = await readCollectionPolicy(client);
  const { rows: [reset] } = await client.query(`UPDATE parcels SET status='PENDING_COLLECTION',collected_at=NULL,
    collection_deadline=NOW() + $2::int * INTERVAL '1 day', overdue_reminder_days=$3::jsonb, updated_at=NOW()
    WHERE parcel_id=$1 RETURNING collection_deadline`, [parcel.parcel_id, policy.collection_days, JSON.stringify(policy.reminder_days)]);
  return recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.PARCEL_COLLECTION_CORRECTED,
    entityType: 'PARCEL', entityId: parcel.parcel_id, entityReference: parcel.tracking_number,
    description: 'Collection reversed from Collected to Pending Collection.',
    metadata: { reason, previous_collection: previous,
      changes: {
        status: { before: 'COLLECTED', after: 'PENDING_COLLECTION' },
        collection_deadline: {
          before: parcel.collection_deadline ? new Date(parcel.collection_deadline).toISOString() : null,
          after: reset.collection_deadline.toISOString()
        }
      } } });
}
