import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool, type PoolClient } from 'pg';
import { env } from '../config/env.js';

let sharedPool: Pool | undefined;

export interface MigrationDigest {
  version: string;
  checksum: string | null;
}

interface MigrationFile extends MigrationDigest {
  checksum: string;
  sql: string;
}

export function migrationChecksum(sql: string): string {
  return createHash('sha256').update(sql, 'utf8').digest('hex');
}

export function validateAppliedMigrations(
  migrations: readonly MigrationDigest[],
  applied: readonly MigrationDigest[],
): void {
  const known = new Map(migrations.map((migration) => [migration.version, migration.checksum]));
  const appliedByVersion = new Map(applied.map((record) => [record.version, record.checksum]));
  for (const record of applied) {
    const expected = known.get(record.version);
    if (expected === undefined) {
      throw new Error('Unknown PostgreSQL migration version was found.');
    }
    if (!record.checksum || record.checksum !== expected) {
      throw new Error('PostgreSQL migration checksum is missing or does not match.');
    }
  }
  let unappliedVersionSeen = false;
  for (const migration of migrations) {
    if (!appliedByVersion.has(migration.version)) {
      unappliedVersionSeen = true;
    } else if (unappliedVersionSeen) {
      throw new Error('PostgreSQL migration history is out of order.');
    }
  }
}

export function isPostgresError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as Record<string, unknown>;
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  const pgNetworkCodes = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'ENOTFOUND',
    'EAI_AGAIN',
  ]);
  return /^[0-9A-Z]{5}$/.test(code) ||
    pgNetworkCodes.has(code) ||
    typeof candidate.severity === 'string' ||
    typeof candidate.routine === 'string';
}

export function createPostgresPool(
  connectionString = env.databaseUrl,
  requireTls = process.env.NODE_ENV === 'production',
): Pool {
  if (!connectionString) {
    throw new Error('DATABASE_URL is required when STORAGE_DRIVER=postgres.');
  }
  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 10000,
    keepAlive: true,
    application_name: 'twiggy-genie-backend',
    ...(requireTls ? { ssl: { rejectUnauthorized: true } } : {}),
  });
  // Do not print the driver error: some PostgreSQL errors include connection details.
  pool.on('error', () => {
    console.error('PostgreSQL idle connection error.');
  });
  return pool;
}

export function getPostgresPool(): Pool {
  if (!sharedPool) sharedPool = createPostgresPool();
  return sharedPool;
}

export async function checkPostgresReadiness(pool = getPostgresPool()): Promise<void> {
  try {
    await pool.query('SELECT 1');
  } catch {
    throw new Error('PostgreSQL readiness check failed.');
  }
}

async function loadMigrationFiles(migrationDirectory: string): Promise<MigrationFile[]> {
  const names = (await readdir(migrationDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  if (names.length === 0) throw new Error('No PostgreSQL migrations were found.');
  return Promise.all(names.map(async (version) => {
    const sql = await readFile(path.join(migrationDirectory, version), 'utf8');
    return { version, checksum: migrationChecksum(sql), sql };
  }));
}

export async function runPostgresMigrations(
  pool = getPostgresPool(),
  migrationDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations'),
): Promise<void> {
  const migrations = await loadMigrationFiles(migrationDirectory);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('twiggy_genie_schema_migrations'))");
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    // Upgrade the empty ledger shape created by the Phase 1 runner. Existing
    // rows without checksums are rejected below because their SQL cannot be
    // authenticated retroactively from the database alone.
    await client.query('ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum text');
    const applied = await client.query<MigrationDigest>(
      'SELECT version, checksum FROM schema_migrations',
    );
    validateAppliedMigrations(migrations, applied.rows);
    await client.query('ALTER TABLE schema_migrations ALTER COLUMN checksum SET NOT NULL');
    const appliedVersions = new Set(applied.rows.map((row) => row.version));
    for (const migration of migrations) {
      if (appliedVersions.has(migration.version)) continue;
      await client.query(migration.sql);
      await client.query(
        'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
        [migration.version, migration.checksum],
      );
    }
    await client.query('COMMIT');
  } catch {
    await rollbackQuietly(client);
    throw new Error('PostgreSQL migration failed or schema drift was detected.');
  } finally {
    client.release();
  }
}

async function rollbackQuietly(client: PoolClient): Promise<void> {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Preserve the controlled migration error; driver output can include details.
  }
}

export async function initializePostgresStorage(): Promise<void> {
  const pool = getPostgresPool();
  await checkPostgresReadiness(pool);
  await runPostgresMigrations(pool);
  await checkPostgresReadiness(pool);
}

export async function closePostgresStorage(): Promise<void> {
  const pool = sharedPool;
  sharedPool = undefined;
  if (pool) await pool.end();
}
