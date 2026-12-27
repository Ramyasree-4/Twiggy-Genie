import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import authRoutes from '../routes/auth.js';
import { verifyBearerToken } from '../services/authService.js';
import { evalTokenRateLimitPolicy, resetEvalTokenRateLimitForTests } from '../services/evalTokenRateLimit.js';

test('eval token contract creates fresh users and rate-limits abusive repeated requests', async () => {
  resetEvalTokenRateLimitForTests();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api', authRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/eval/token`;
  const profile = { diet: 'veg', allergens: [], city: 'Hyderabad', budget: 500 };
  const request = (ip: string, body: unknown) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify(body),
  });

  try {
    const firstResponse = await request('198.51.100.51', profile);
    const secondResponse = await request('198.51.100.51', profile);
    assert.equal(firstResponse.status, 200);
    assert.equal(secondResponse.status, 200);
    const first = await firstResponse.json() as { token: string };
    const second = await secondResponse.json() as { token: string };
    assert.notEqual(first.token, second.token);
    assert.notEqual(verifyBearerToken(`Bearer ${first.token}`), verifyBearerToken(`Bearer ${second.token}`));

    for (let index = 0; index < evalTokenRateLimitPolicy.maxRequests; index++) {
      const response = await request('198.51.100.52', { ...profile, budget: -1 });
      assert.equal(response.status, 400, `invalid request ${index + 1} reaches schema validation within the quota`);
    }
    const blocked = await request('198.51.100.52', profile);
    assert.equal(blocked.status, 429);
    assert.match(blocked.headers.get('retry-after') || '', /^\d+$/);
    const body = await blocked.json() as { error: string };
    assert.match(body.error, /too many evaluation token requests/i);

    const anotherIp = await request('198.51.100.53', profile);
    assert.equal(anotherIp.status, 200, 'one caller cannot consume another IP window');
  } finally {
    resetEvalTokenRateLimitForTests();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
