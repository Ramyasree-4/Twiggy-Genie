import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveApiBase } from '../src/api/baseUrl.ts';

test('API base defaults to one same-origin /api prefix', () => {
  assert.equal(resolveApiBase(undefined), '/api');
  assert.equal(resolveApiBase('  '), '/api');
  assert.equal(resolveApiBase('/api/'), '/api');
});

test('backend origins and API roots resolve to exactly one /api prefix', () => {
  assert.equal(resolveApiBase('https://twiggy-genie-7vuy.onrender.com'), 'https://twiggy-genie-7vuy.onrender.com/api');
  assert.equal(resolveApiBase('https://twiggy-genie-7vuy.onrender.com/'), 'https://twiggy-genie-7vuy.onrender.com/api');
  assert.equal(resolveApiBase('https://twiggy-genie-7vuy.onrender.com/api/'), 'https://twiggy-genie-7vuy.onrender.com/api');
});
