import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import assistantRoutes from '../routes/assistant.js';
import { RESTAURANTS } from '../data/dataset.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { restaurantStatusReply } from '../services/restaurantStatusService.js';

const cities = [...new Set(RESTAURANTS.map(r => r.city))].sort();

for (const city of cities) {
  test(`closed status in ${city} ignores saved food filters and never calls commerce tools`, async () => {
    const { user } = createEvalUser({ city, diet: 'veg', allergens: ['peanut'], budget: 500 });
    const expected = RESTAURANTS.filter(r => r.city === city && !r.isOpen);
    const queries = [
      'Which restaurants are closed?',
      `Show closed restaurants in ${city}.`,
      'Which restaurants are not accepting orders?',
      'List restaurants currently unavailable.',
      `Which restaurants are currently closed in ${city}? Show their names and operating status. Do not recommend dishes or add anything to my cart.`,
    ];
    for (const query of queries) {
      const result = await executeNaturalLanguageCommand(query, 'auto', user.id, 'closed-status');
      assert.deepEqual(result.toolTraces, [], query);
      assert.equal(result.cart.itemCount, 0);
      assert.deepEqual(user.allergens, ['peanut']);
      if (!expected.length) {
        assert.match(result.reply, /no closed restaurants/i);
      } else {
        for (const r of expected) assert.ok(result.reply.includes(`${r.name} (${r.id}, ${r.city}) — closed`), query);
        for (const r of RESTAURANTS.filter(r => r.isOpen || r.city !== city)) {
          assert.ok(!result.reply.includes(`(${r.id},`), `Unexpected ${r.id}: ${query}`);
        }
      }
    }
    console.log('CLOSED_STATUS ' + JSON.stringify({ city, closed: expected.length, mcp_calls: 0 }));
  });
}

test('status reports no records when none are found', () => {
  assert.match(restaurantStatusReply('Which restaurants are closed?', 'No such city')!, /no closed restaurants/i);
});

test('authenticated assistant reproduces the exact closed-status request without MCP calls', async () => {
  const { token } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 500 });
  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistantRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  try {
    const command = 'Which restaurants are currently closed in Bengaluru? Show their names and operating status. Do not recommend dishes or add anything to my cart.';
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/assistant/command`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, provider: 'auto', sessionId: 'closed-http' }),
    });
    assert.equal(response.status, 200);
    const result = await response.json() as { reply: string; toolTraces: unknown[]; cart: { itemCount: number } };
    assert.deepEqual(result.toolTraces, []);
    assert.equal(result.cart.itemCount, 0);
    for (const r of RESTAURANTS.filter(r => r.city === 'Bengaluru' && !r.isOpen)) {
      assert.ok(result.reply.includes(`${r.name} (${r.id}, ${r.city}) — closed`));
    }
    console.log('CLOSED_HTTP ' + JSON.stringify({ mcp_calls: result.toolTraces, reply: result.reply }));
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
