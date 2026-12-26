import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

export function registerMcpProxyHandlers(server: Server, backendClient: Client): void {
  server.setRequestHandler(ListToolsRequestSchema, async () => backendClient.listTools());
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) =>
    backendClient.callTool(params)
  );
}
