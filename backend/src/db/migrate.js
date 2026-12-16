import "dotenv/config";

import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { pool } from "./pool.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(currentDir, "migrations");

async function transaction(client, run) {
  await client.query("BEGIN");
  try {
    await run();
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function migrate() {
  const [flag, baseline, ...extra] = process.argv.slice(2);
  const migrationFiles = (await readdir(migrationsDir))
    .filter((fileName) => fileName.endsWith(".sql"))
    .sort();
  if (flag !== undefined && (flag !== "--baseline-through" || !migrationFiles.includes(baseline) || extra.length)) {
    throw new Error("Usage: npm run db:migrate -- [--baseline-through <verified migration filename>]");
  }

  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('parcel_nexus_schema_migrations'))");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query("SELECT filename FROM schema_migrations");
    const applied = new Set(rows.map(row => row.filename));
    const { rows: [schema] } = await client.query(`SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations'
    ) AS existing`);

    if (baseline) {
      if (applied.size || !schema.existing) throw new Error("A baseline is only allowed on an existing database without migration history.");
      await transaction(client, async () => {
        await client.query("INSERT INTO schema_migrations(filename) SELECT unnest($1::text[])",
          [migrationFiles.slice(0, migrationFiles.indexOf(baseline) + 1)]);
      });
      console.log(`Recorded verified baseline through ${baseline}. No migration SQL ran.`);
      return;
    }

    if (!applied.size && schema.existing) {
      throw new Error("Existing schema has no migration history. Verify which migrations ran, then use --baseline-through <filename> before migrating.");
    }

    for (const filename of migrationFiles) {
      if (applied.has(filename)) continue;
      const source = (await readFile(resolve(migrationsDir, filename), "utf8")).trim();
      // The outer transaction also records completion for older files with their own wrapper.
      const sql = source.replace(/^BEGIN;\s*([\s\S]*)\s*COMMIT;$/i, "$1");
      await transaction(client, async () => {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [filename]);
      });
      console.log(`Applied migration: ${filename}`);
    }
    console.log("Database migrations up to date.");
  } finally {
    try { await client.query("SELECT pg_advisory_unlock(hashtext('parcel_nexus_schema_migrations'))"); }
    finally { client.release(); }
  }
}

migrate()
  .catch((error) => {
    console.error("Database schema migration failed.");
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
