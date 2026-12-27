import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveStorageDriver } from '../config/storageConfig.js';
import {
  createPostgresPool,
  isPostgresError,
  migrationChecksum,
  validateAppliedMigrations,
} from '../db/postgres.js';

test('development and tests retain JSON storage by default', () => {
  assert.equal(resolveStorageDriver(undefined, 'development'), 'json');
  assert.equal(resolveStorageDriver(undefined, 'test'), 'json');
  assert.equal(resolveStorageDriver('json', 'development'), 'json');
});

test('PostgreSQL must be selected explicitly in production', () => {
  assert.equal(resolveStorageDriver('postgres', 'production'), 'postgres');
  assert.throws(() => resolveStorageDriver(undefined, 'production'), /explicitly configured/);
  assert.equal(resolveStorageDriver('json', 'production', '/var/data/runtime-state.json'), 'json');
  assert.equal(resolveStorageDriver('json', 'production', '/tmp/twiggy-genie/runtime-state.json'), 'json');
  assert.equal(resolveStorageDriver('json', 'production', '/tmp/twiggy-genie/runtime-state.json'), 'json');
  assert.throws(
    () => resolveStorageDriver('json', 'production'),
    /absolute STATE_PERSISTENCE_FILE outside the repository/,
  );
  assert.throws(
    () => resolveStorageDriver('json', 'production', 'runtime-state.json'),
    /absolute STATE_PERSISTENCE_FILE outside the repository/,
  );
});

test('unsupported storage driver values fail configuration', () => {
  assert.throws(() => resolveStorageDriver('memory', 'development'), /either json or postgres/);
});

test('production PostgreSQL pools require certificate-verified TLS without connecting', async () => {
  const pool = createPostgresPool('postgresql://user:placeholder@localhost/twiggy?sslmode=disable', true);
  try {
    assert.equal(typeof pool.options.ssl, 'object');
    assert.equal((pool.options.ssl as { rejectUnauthorized?: boolean }).rejectUnauthorized, true);
    assert.equal(pool.options.connectionTimeoutMillis, 5000);
    assert.equal(pool.options.statement_timeout, 10000);
  } finally {
    await pool.end();
  }
});

test('migration checksums accept matching ledger entries and reject missing, changed, and unknown migrations', () => {
  const sql = 'CREATE TABLE phase_one_test (id integer);';
  const digest = migrationChecksum(sql);
  assert.equal(digest, migrationChecksum(sql));
  const files = [{ version: '0001_schema.sql', checksum: digest }];
  assert.doesNotThrow(() => validateAppliedMigrations(files, files));
  assert.throws(
    () => validateAppliedMigrations(files, [{ version: '0002_unknown.sql', checksum: digest }]),
    /Unknown PostgreSQL migration version/,
  );
  assert.throws(
    () => validateAppliedMigrations(files, [{ version: '0001_schema.sql', checksum: '0'.repeat(64) }]),
    /checksum is missing or does not match/,
  );
  assert.throws(
    () => validateAppliedMigrations(files, [{ version: '0001_schema.sql', checksum: null }]),
    /checksum is missing or does not match/,
  );
  assert.throws(
    () => validateAppliedMigrations([
      ...files,
      { version: '0002_next.sql', checksum: migrationChecksum('SELECT 2;') },
    ], [{ version: '0002_next.sql', checksum: migrationChecksum('SELECT 2;') }]),
    /history is out of order/,
  );
});

test('PostgreSQL driver errors are recognized for sanitized HTTP handling', () => {
  assert.equal(isPostgresError({ code: '23505', message: 'detail must not be logged' }), true);
  assert.equal(isPostgresError({ code: 'ECONNREFUSED', message: 'connection refused' }), true);
  assert.equal(isPostgresError(new Error('ordinary application error')), false);
});
