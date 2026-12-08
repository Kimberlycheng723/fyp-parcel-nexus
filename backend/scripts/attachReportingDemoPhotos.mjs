import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const manifestPath = path.resolve('private-uploads/reporting-demo-photos.json');
const dataset = 'reporting-demo-2026-mar-oct';
function photoId(hash) {
  const digits = hash.slice(0, 32).split(''); digits[12] = '4'; digits[16] = '8';
  const value = digits.join('');
  return [value.slice(0, 8), value.slice(8, 12), value.slice(12, 16), value.slice(16, 20), value.slice(20)].join('-');
}

if (process.argv.includes('--prepare')) {
  const sources = process.argv.slice(process.argv.indexOf('--prepare') + 1);
  assert.ok(sources.length > 0 && sources.length <= 10, 'Provide between one and ten sample JPEG photos.');
  const photos = [];
  await mkdir(path.resolve('uploads/parcels'), { recursive: true });
  await mkdir(path.resolve('private-uploads/collections'), { recursive: true, mode: 0o700 });
  for (const source of sources) {
    const bytes = await readFile(source);
    assert.ok(bytes.length > 3 && bytes.length <= 5 * 1024 * 1024 && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])), 'A valid JPEG under 5 MB is required.');
    const sha256 = createHash('sha256').update(bytes).digest('hex'), filename = photoId(sha256) + '.jpg';
    const registrationFilename = '1793197200000-' + filename;
    await writeFile(path.resolve('uploads/parcels', registrationFilename), bytes, { mode: 0o600 });
    await writeFile(path.resolve('private-uploads/collections', filename), bytes, { mode: 0o600 });
    photos.push({ registration_url: '/uploads/parcels/' + registrationFilename, filename, mime: 'image/jpeg', size: bytes.length, sha256 });
  }
  await writeFile(manifestPath, JSON.stringify(photos, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ prepared_photos: photos.length, copies_are_unmodified: true }));
} else {
  assert.equal(process.env.NODE_ENV, 'development');
  assert.ok(['postgres', 'localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname));
  const photos = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.ok(photos.length);
  for (const photo of photos) {
    assert.match(photo.filename, /^[0-9a-f-]{36}\.jpg$/);
    assert.match(photo.registration_url, /^\/uploads\/parcels\/\d+-[0-9a-f-]{36}\.jpg$/);
    for (const file of [path.resolve('private-uploads/collections', photo.filename), path.resolve('.' + photo.registration_url)]) {
      const bytes = await readFile(file);
      assert.equal(bytes.length, photo.size);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), photo.sha256);
    }
  }
  const { pool } = await import('../src/db/pool.js');
  const db = await pool.connect();
  const triggers = [['parcels', 'set_parcels_updated_at'], ['collection_verification_evidence', 'set_collection_evidence_updated_at'],
    ['collection_verification_evidence', 'protect_collection_evidence']];
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='5s'");
    await db.query('LOCK TABLE parcels,collection_verification_evidence,audit_logs IN SHARE ROW EXCLUSIVE MODE');
    const parcels = (await db.query(`SELECT p.* FROM parcels p WHERE EXISTS(
      SELECT 1 FROM audit_logs a WHERE a.entity_type='PARCEL' AND a.entity_id=p.parcel_id AND a.metadata->>'dataset'=$1)`, [dataset])).rows;
    assert.equal(parcels.length, 300, 'Only the 300 reporting sample parcels should be updated.');
    const ids = parcels.map(row => row.parcel_id);
    const evidence = (await db.query(`SELECT e.*,s.collection_id FROM collection_verification_evidence e
      JOIN collection_verification_sessions s USING(session_id) WHERE e.parcel_id=ANY($1::uuid[])`, [ids])).rows;
    const audits = (await db.query("SELECT * FROM audit_logs WHERE entity_type='PARCEL' AND entity_id=ANY($1::uuid[])", [ids])).rows;
    const backupPath = '/tmp/parcel-nexus-before-demo-photos-' + Date.now() + '.json';
    await writeFile(backupPath, JSON.stringify({ parcels, evidence, audits }), { mode: 0o600, flag: 'wx' });
    for (const [table, trigger] of triggers) await db.query(`ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`);
    const chosen = new Map(parcels.map(parcel => [parcel.parcel_id, photos[(Number(parcel.tracking_number.slice(-4)) - 1) % photos.length]]));
    for (const parcel of parcels) {
      const photo = chosen.get(parcel.parcel_id);
      assert.ok(photo);
      await db.query('UPDATE parcels SET parcel_photo_url=$2 WHERE parcel_id=$1', [parcel.parcel_id, photo.registration_url]);
      await db.query(`UPDATE audit_logs SET metadata=jsonb_set(metadata,'{registration_photo}',jsonb_build_object('photo',$2::text))
        WHERE entity_type='PARCEL' AND entity_id=$1 AND action='Parcel Registered'`, [parcel.parcel_id, photo.registration_url]);
    }
    for (const record of evidence) {
      const photo = chosen.get(record.parcel_id), uploaded = new Date(new Date(record.verified_at).getTime() + 60000).toISOString();
      await db.query(`UPDATE collection_verification_evidence SET photo_filename=$2,photo_mime_type=$3,photo_size=$4,
        photo_sha256=$5,photo_uploaded_at=$6 WHERE evidence_id=$1`, [record.evidence_id, photo.filename, photo.mime, photo.size, photo.sha256, uploaded]);
      await db.query(`UPDATE audit_logs SET metadata=jsonb_set(metadata,'{previous_collection}',
          (metadata->'previous_collection')||jsonb_build_object('photo_filename',$3::text,'photo_mime_type',$4::text,'photo_uploaded_at',$5::text))
        WHERE entity_type='PARCEL' AND entity_id=$1 AND action='Parcel Collection Corrected'
          AND metadata->'previous_collection'->>'collection_id'=$2`, [record.parcel_id, record.collection_id, photo.filename, photo.mime, uploaded]);
    }
    for (const [table, trigger] of triggers) await db.query(`ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`);
    const after = (await db.query('SELECT * FROM parcels WHERE parcel_id=ANY($1::uuid[])', [ids])).rows;
    for (const before of parcels) {
      const parcel = after.find(row => row.parcel_id === before.parcel_id);
      assert.deepEqual({ ...parcel, parcel_photo_url: before.parcel_photo_url }, before, 'Only the registration-photo field may change.');
    }
    await db.query('COMMIT');
    console.log(JSON.stringify({ registration_photos: parcels.length, collection_photos: evidence.length, unique_images: photos.length, dates_and_statuses_preserved: true, backup: backupPath }));
  } catch (error) { await db.query('ROLLBACK'); console.error(error); process.exitCode = 1; }
  finally { db.release(); await pool.end(); }
}
