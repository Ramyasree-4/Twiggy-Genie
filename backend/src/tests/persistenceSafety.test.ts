import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import path from 'node:path';
import { resolvePersistenceFile } from '../store/state.js';

test('production persistence requires an explicit non-repository absolute path', () => {
  assert.throws(() => resolvePersistenceFile(undefined, 'production', () => false), /STATE_PERSISTENCE_FILE.*absolute path/i);
  assert.throws(() => resolvePersistenceFile('', 'production', () => false), /STATE_PERSISTENCE_FILE.*absolute path/i);
  const localPath = resolvePersistenceFile(undefined, 'development', () => false);
  assert.throws(() => resolvePersistenceFile(localPath, 'production', () => true), /repository-local/i);
  assert.equal(
    resolvePersistenceFile('/var/data/runtime-state.json', 'production', () => false),
    path.resolve('/var/data/runtime-state.json'),
  );
  assert.equal(
    resolvePersistenceFile('/tmp/twiggy-genie/runtime-state.json', 'production', () => false),
    path.resolve('/tmp/twiggy-genie/runtime-state.json'),
  );
});

test('production refuses to start with an unreadable old file in place of missing configured state', () => {
  const configured = path.resolve('/var/data/runtime-state.json');
  const defaultState = resolvePersistenceFile(undefined, 'development', () => false);
  assert.throws(
    () => resolvePersistenceFile(configured, 'production', filePath => filePath === defaultState),
    /existing local state.*back up and migrate/i,
  );
});

test('production exits rather than continuing with empty state after persisted JSON corruption', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'twiggy-corrupt-state-'));
  const file = path.join(directory, 'runtime-state.json');
  fs.writeFileSync(file, '{invalid persisted state', 'utf8');
  try {
    const child = spawnSync(process.execPath, [
      '--input-type=module', '-e', "await import('./.test-dist/store/state.js')",
    ], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { ...process.env, NODE_ENV: 'production', STATE_PERSISTENCE_FILE: file },
    });
    assert.notEqual(child.status, 0);
    assert.match(`${child.stdout}\n${child.stderr}`, /refusing to start with empty state/i);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('local development keeps the existing default JSON persistence path', () => {
  const resolved = resolvePersistenceFile(undefined, 'development', () => false);
  assert.equal(path.basename(resolved), 'runtime-state.json');
  assert.doesNotMatch(resolved, /[\/]var[\/]data[\/]/i);
});
