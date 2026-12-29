const reasons = new Set(['DATABASE_DNS_UNRESOLVED', 'DATABASE_AUTH_REJECTED', 'DATABASE_NOT_FOUND',
  'DATABASE_SCHEMA_MISMATCH', 'DATABASE_CONNECTION_REFUSED', 'DATABASE_TLS_ERROR', 'DATABASE_CONNECTION_LIMIT',
  'DATABASE_POOL_TIMEOUT', 'DATABASE_CONNECTION_TIMEOUT', 'DATABASE_QUERY_FAILED', 'DATABASE_UNAVAILABLE']);

export function logServiceRequestFailure(error: any) {
  if (error?.code === 'ERR_CANCELED' || error?.response?.status < 500) return;
  const path = String(error?.config?.url || '').split('?')[0];
  const operation = path === '/api/v2/auth/login' ? 'sign-in'
    : path === '/api/v2/content/public/articles' ? 'public-articles'
    : path === '/api/v2/supplements/all' ? 'public-products' : undefined;
  if (!operation) return;
  const input = error?.response?.data?.diagnostic;
  const diagnostic = input?.version === 1 && input?.component === 'database' && reasons.has(input.reason)
    ? { component: 'database', reason: input.reason,
      prismaCode: typeof input.prismaCode === 'string' && /^P\d{4}$/.test(input.prismaCode) ? input.prismaCode : undefined }
    : undefined;
  // Never log the Axios object, request payload, headers, email, password, or response body.
  console.error('[HLS API] Request failed', { operation, httpStatus: error?.response?.status,
    diagnostic: diagnostic || { reason: 'NO_SAFE_DIAGNOSTIC_AVAILABLE' } });
}
