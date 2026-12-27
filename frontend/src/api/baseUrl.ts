export function resolveApiBase(configured: string | undefined): string {
  const base = configured?.trim().replace(/\/+$/, '');
  if (!base) return '/api';
  return /\/api$/i.test(base) ? base : `${base}/api`;
}
