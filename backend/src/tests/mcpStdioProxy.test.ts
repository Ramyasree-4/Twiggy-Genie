import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import authRoutes from '../routes/auth.js';
import mcpRoutes from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('stdio MCP proxy forwards authenticated tool schemas and calls to backend /mcp', async () => {
  const { token } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Pune',
    budget: 500,
  });
  const app = express();
  app.use(express.json());
  app.use('/api', authRoutes);
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const port = (server.address() as AddressInfo).port;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(projectRoot, 'mcp-server', 'dist', 'index.js')],
    cwd: projectRoot,
    env: {
      ...getDefaultEnvironment(),
      BACKEND_MCP_URL: `http://127.0.0.1:${port}/mcp`,
      MCP_BEARER_TOKEN: token,
    },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'twiggy-stdio-proxy-test', version: '1.0.0' });
  let connected = false;

  try {
    await client.connect(transport);
    connected = true;
    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((tool) => tool.name).sort(),
      [
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'list_orders',
        'place_order',
        'preview_order',
        'search_dishes',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]
    );
    assert.ok(tools.tools.every((tool) => tool.inputSchema));
    assert.ok(tools.tools.every((tool) => tool.outputSchema));

    const result = await client.callTool({
      name: 'search_dishes',
      arguments: {
        city: 'Pune',
        diet: 'veg',
        max_price: 300,
        limit: 2,
      },
    });
    assert.equal(result.isError, undefined);
    const data = result.structuredContent as {
      city?: string;
      dishes?: Array<{
        dish_id: string;
        restaurant_id: string;
        city: string;
        price: number;
      }>;
    } | undefined;
    assert.equal(data?.city, 'Pune');
    assert.equal(data?.dishes?.length, 2);
    for (const dish of data?.dishes ?? []) {
      assert.match(dish.dish_id, /^D\d{4}$/);
      assert.match(dish.restaurant_id, /^R\d{3}$/);
      assert.equal(dish.city, 'Pune');
      assert.ok(dish.price < 300);
    }
  } finally {
    if (connected) await client.close();
    else await transport.close();
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
