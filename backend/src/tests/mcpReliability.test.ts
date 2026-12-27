import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpRequestHandler } from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';

for (const rejectedPhase of ['connect', 'handleRequest'] as const) {
  test(`MCP converts rejected ${rejectedPhase} promises to a controlled 500 and closes resources`, async () => {
    let serverClosed = 0;
    let transportClosed = 0;
    const secretLikeFailure = new Error('secret-key-and-internal-stack-must-not-leak');
    const fakeServer = {
      connect: async () => {
        if (rejectedPhase === 'connect') throw secretLikeFailure;
      },
      close: async () => { serverClosed += 1; },
    } as unknown as McpServer;
    const fakeTransport = {
      close: async () => { transportClosed += 1; },
      handleRequest: async () => {
        if (rejectedPhase === 'handleRequest') throw secretLikeFailure;
      },
    } as unknown as StreamableHTTPServerTransport;

    const app = express();
    app.use(express.json());
    app.all('/mcp', createMcpRequestHandler({
      createServer: () => fakeServer,
      createTransport: () => fakeTransport,
    }));
    const httpServer = await new Promise<ReturnType<typeof app.listen>>(resolve => {
      const listener = app.listen(0, () => resolve(listener));
    });
    const user = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 500 });

    try {
      const response = await fetch(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      });
      assert.equal(response.status, 500);
      const body = await response.text();
      assert.equal(body, JSON.stringify({ error: 'MCP request failed.' }));
      assert.doesNotMatch(body, /secret-key|stack|Error:/i);
      assert.equal(serverClosed, 1);
      assert.equal(transportClosed, 1);
    } finally {
      httpServer.closeAllConnections();
      await new Promise<void>(resolve => httpServer.close(() => resolve()));
    }
  });
}
