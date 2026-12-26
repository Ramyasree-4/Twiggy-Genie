import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { getBackendMcpConfig } from './client.js';
import { registerMcpProxyHandlers } from './tools.js';

async function main() {
  const config = getBackendMcpConfig();
  const backendClient = new Client({
    name: 'twiggy-genie-stdio-proxy-client',
    version: '1.0.0',
  });
  const backendTransport = new StreamableHTTPClientTransport(new URL(config.url), {
    requestInit: {
      headers: { Authorization: `Bearer ${config.bearerToken}` },
    },
  });
  await backendClient.connect(backendTransport);

  const server = new Server({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  }, {
    capabilities: { tools: { listChanged: true } },
  });

  registerMcpProxyHandlers(server, backendClient);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Twiggy Genie MCP stdio proxy connected to the authenticated backend /mcp endpoint');

  process.once('SIGINT', () => void backendClient.close());
  process.once('SIGTERM', () => void backendClient.close());
}

main().catch((err) => {
  console.error('Fatal MCP Server error:', err);
  process.exit(1);
});
