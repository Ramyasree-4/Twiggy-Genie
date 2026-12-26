import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const configUrl = new URL('../config/env.js', import.meta.url).href;

function readJwtSecret(environment: NodeJS.ProcessEnv) {
  const script = `import { env } from ${JSON.stringify(configUrl)}; process.stdout.write(env.jwtSecret);`;
  return spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: environment,
  });
}

test('JWT secret respects process environment over dotenv values', () => {
  const secret = 'test-secret-with-more-than-thirty-two-characters';
  const result = readJwtSecret({
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: secret,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, secret);
});

test('development mode does not use a known example JWT secret', () => {
  const placeholder = 'change-this-to-a-strong-random-secret-in-production';
  const result = readJwtSecret({
    ...process.env,
    NODE_ENV: 'development',
    JWT_SECRET: placeholder,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(result.stdout, placeholder);
});

test('production mode refuses to start without a configured strong JWT secret', () => {
  const environment: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production' };
  delete environment.JWT_SECRET;
  const result = readJwtSecret(environment);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET must be a private value/);
});
