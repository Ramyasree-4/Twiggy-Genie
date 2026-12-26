import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export function getBackendMcpConfig(): { url: string; bearerToken: string } {
  const url = process.env.BACKEND_MCP_URL?.trim() || 'http://localhost:4000/mcp';
  const bearerToken = process.env.MCP_BEARER_TOKEN?.trim();

  try {
    new URL(url);
  } catch {
    throw new Error('BACKEND_MCP_URL must be an absolute URL.');
  }
  if (!bearerToken) {
    throw new Error('MCP_BEARER_TOKEN is required to connect the stdio proxy to the authenticated backend.');
  }

  return { url, bearerToken };
}
