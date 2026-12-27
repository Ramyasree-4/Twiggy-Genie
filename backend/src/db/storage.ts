import { env } from '../config/env.js';
import { closePostgresStorage, initializePostgresStorage } from './postgres.js';

export class PersistenceAdapterNotIntegratedError extends Error {
  constructor() {
    super('PostgreSQL is ready, but application repositories remain on the JSON adapter. Startup is blocked until the repository integration phase.');
    this.name = 'PersistenceAdapterNotIntegratedError';
  }
}

/**
 * Phase 1 prepares and verifies PostgreSQL but deliberately refuses to serve
 * requests in PostgreSQL mode until business services use the repository
 * interface. JSON mode remains the existing local/test implementation.
 */
export async function initializeConfiguredStorage(): Promise<void> {
  if (env.storageDriver === 'json') return;
  await initializePostgresStorage();
  throw new PersistenceAdapterNotIntegratedError();
}

export async function closeConfiguredStorage(): Promise<void> {
  await closePostgresStorage();
}
