import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import mcpRoutes from '../routes/mcp.js';
import { RESTAURANTS } from '../data/dataset.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';

test('open discovery, closed status and ordinary searches remain distinct', async () => {
  const { user, token } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const run = (command: string) => executeNaturalLanguageCommand(command, 'demo', user.id, 'open-filter');
  for (const command of ['Find only open restaurants in Hyderabad', 'Show currently open restaurants in Hyderabad',
    'Find restaurants in Hyderabad, exclude closed restaurants']) {
    const result = await run(command);
    const trace = result.toolTraces.find(t => t.tool === 'search_restaurants');
    assert.ok(trace, command);
    assert.equal(trace.arguments.open_only, true, command);
    assert.equal(trace.arguments.city, 'Hyderabad');
    assert.equal(trace.arguments.diet, 'veg');
    assert.deepEqual(trace.arguments.exclude_allergens, ['peanut']);
    const rows = (trace.result as { restaurants: Array<{ is_open: boolean }> }).restaurants;
    assert.ok(rows.every(r => r.is_open), command);
    console.log('OPEN_SEARCH_TRACE ' + JSON.stringify(trace.arguments));
  }
  const closed = await run('Which restaurants are closed in Hyderabad?');
  assert.deepEqual(closed.toolTraces, []);
  const expected = RESTAURANTS.filter(r => r.city === 'Hyderabad' && !r.isOpen);
  for (const restaurant of expected) assert.ok(closed.reply.includes(restaurant.id));
  if (!expected.length) assert.match(closed.reply, /no closed/i);
  const normal = await run('Find restaurants in Hyderabad');
  assert.equal(normal.toolTraces.find(t => t.tool === 'search_restaurants')?.arguments.open_only, undefined);

  const app = express();
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const client = new Client({ name: 'open-discovery-test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`),
      { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    const args = { city: 'Hyderabad', open_only: true, include_closed: true };
    const response = await client.callTool({ name: 'search_restaurants', arguments: args });
    assert.ok(!response.isError);
    const data = response.structuredContent as { applied_filters: { open_only: boolean; diet: string; exclude_allergens: string[] };
      restaurants: Array<{ is_open: boolean }> };
    assert.equal(data.applied_filters.open_only, true);
    assert.equal(data.applied_filters.diet, 'veg');
    assert.deepEqual(data.applied_filters.exclude_allergens, ['peanut']);
    assert.ok(data.restaurants.every(r => r.is_open));
    console.log('OPEN_MCP_RESULT ' + JSON.stringify({ args, count: data.restaurants.length, filters: data.applied_filters }));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
