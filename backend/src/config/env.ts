import crypto from 'crypto';
import dotenv from 'dotenv';
import { resolveStorageDriver } from './storageConfig.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

function cleanEnv(val?: string): string {
  return (val || '').trim().replace(/^["']|["']$/g, '');
}

function getJwtSecret(): string {
  const configured = cleanEnv(process.env.JWT_SECRET);
  const knownPlaceholders = new Set([
    'twiggy-genie-dev-jwt-secret-change-me',
    'change-this-to-a-strong-random-secret-in-production',
  ]);
  if (configured.length >= 32 && !knownPlaceholders.has(configured.toLowerCase())) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be a private value of at least 32 characters in production.');
  }
  return crypto.randomBytes(32).toString('base64url');
}

const rawProvider = cleanEnv(process.env.AI_PROVIDER).toLowerCase();
const defaultProvider: 'auto' | 'openai' | 'gemini' | 'mistral' | 'demo' =
  rawProvider === 'openai' ||
  rawProvider === 'gemini' ||
  rawProvider === 'mistral' ||
  rawProvider === 'demo' ||
  rawProvider === 'auto'
    ? rawProvider
    : 'auto';

export const env = {
  port: Number(process.env.PORT) || 4000,
  corsOrigin: cleanEnv(process.env.CORS_ORIGIN) || 'http://localhost:5173',
  demoMode: process.env.DEMO_MODE !== 'false',
  defaultAiProvider: defaultProvider,
  allowDemoFallback: process.env.ALLOW_DEMO_FALLBACK === 'true',
  jwtSecret: getJwtSecret(),
  storageDriver: resolveStorageDriver(
    process.env.STORAGE_DRIVER,
    process.env.NODE_ENV,
    process.env.STATE_PERSISTENCE_FILE,
  ),
  databaseUrl: cleanEnv(process.env.DATABASE_URL),
  openAiApiKey: cleanEnv(process.env.OPENAI_API_KEY),
  openAiModel: cleanEnv(process.env.OPENAI_MODEL) || 'gpt-4o-mini',
  geminiApiKey: cleanEnv(process.env.GEMINI_API_KEY),
  geminiModel: cleanEnv(process.env.GEMINI_MODEL) || 'gemini-2.0-flash',
  mistralApiKey: cleanEnv(process.env.MISTRAL_API_KEY),
  mistralModel: cleanEnv(process.env.MISTRAL_MODEL) || 'mistral-small-latest',
  anthropicApiKey: cleanEnv(process.env.ANTHROPIC_API_KEY),
};
