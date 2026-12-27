import path from 'node:path';

export type StorageDriver = 'json' | 'postgres';

export function resolveStorageDriver(
  configured: string | undefined,
  nodeEnv: string | undefined,
  statePersistenceFile?: string,
): StorageDriver {
  const value = configured?.trim().toLowerCase();
  if (!value) {
    if (nodeEnv === 'production') {
      throw new Error('STORAGE_DRIVER must be explicitly configured in production.');
    }
    return 'json';
  }
  if (value !== 'json' && value !== 'postgres') {
    throw new Error('STORAGE_DRIVER must be either json or postgres.');
  }
  if (nodeEnv === 'production' && value === 'json' &&
      (!statePersistenceFile?.trim() || !path.isAbsolute(statePersistenceFile.trim()))) {
    throw new Error('Production JSON storage requires an absolute STATE_PERSISTENCE_FILE outside the repository.');
  }
  return value;
}
