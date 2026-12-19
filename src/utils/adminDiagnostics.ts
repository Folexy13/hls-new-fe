type Diagnostic = { stage?: string; code?: string; httpStatus?: number; providerCode?: number;
  providerSubcode?: number; databaseCode?: string; hint?: string; providerMessage?: string; diagnosticVersion?: number };

const seen = new Set<string>();
const safeDiagnostic = (value: unknown): Diagnostic | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const input = value as Record<string, unknown>;
  const result: Record<string, string | number> = {};
  for (const key of ['stage', 'code', 'databaseCode']) {
    if (typeof input[key] === 'string' && /^[a-zA-Z0-9_]{1,80}$/.test(input[key] as string)) result[key] = input[key] as string;
  }
  for (const key of ['httpStatus', 'providerCode', 'providerSubcode', 'diagnosticVersion']) {
    if (Number.isSafeInteger(input[key]) && Number(input[key]) >= 0) result[key] = Number(input[key]);
  }
  if (input.diagnosticVersion === 2 && typeof input.providerMessage === 'string') {
    result.providerMessage = input.providerMessage.slice(0, 350)
      .replace(/https?:\/\/\S+/gi, '[URL redacted]')
      .replace(/\b(?:Bearer|Basic)\s+\S+/gi, '[authorization redacted]')
      .replace(/\b(?:api[_ -]?(?:key|secret)|signature|token|password)\s*[:=]\s*[^\s,;]+/gi, '[credential redacted]');
  }
  // Do not log arbitrary response bodies or Axios configs; only this diagnostic projection is allowed.
  return result;
};

export function logAttachmentDiagnostic(attachment: { id: string; status: string; error?: string }) {
  if (!attachment.error) return;
  const marker = ' Diagnostic: ';
  const index = attachment.error.indexOf(marker);
  let diagnostic: Diagnostic | undefined;
  try { if (index >= 0) diagnostic = safeDiagnostic(JSON.parse(attachment.error.slice(index + marker.length))); } catch { /* Legacy errors have no structured diagnostic. */ }
  const key = JSON.stringify([attachment.id, attachment.status, diagnostic]);
  if (seen.has(key)) return;
  if (seen.size >= 100) seen.clear();
  seen.add(key);
  console.error('[WhatsApp attachment] Processing error', { attachmentId: attachment.id, status: attachment.status,
    diagnostic: diagnostic || { code: 'LEGACY_ERROR_RETRY_TO_CAPTURE_DETAILS' } });
}

export function logAdminRequestFailure(error: any, authentication?: { refreshAttempted: boolean; refreshSucceeded: boolean }) {
  const path = String(error?.config?.url || '').split('?')[0];
  if (!/^\/api\/v2\/admin\/(whatsapp|growth)(\/|$)/.test(path) || error?.code === 'ERR_CANCELED') return;
  // Never log the Axios error/config: those contain Authorization, files, and private URLs.
  console.error(path.includes('/growth') ? '[Growth dashboard] Request failed' : '[WhatsApp inbox] Request failed', {
    operation: path.includes('/growth') ? 'growth' : path.includes('/attachments') ? 'attachment' : 'inbox',
    httpStatus: error?.response?.status,
    authenticationReason: error?.response?.status === 401
      ? ({ 'No token provided': 'TOKEN_MISSING', 'Invalid token format': 'TOKEN_MALFORMED', 'Invalid token': 'TOKEN_REJECTED' } as Record<string, string>)[error?.response?.data?.message] || 'AUTHENTICATION_REJECTED'
      : undefined,
    diagnostic: safeDiagnostic(error?.response?.data?.diagnostic),
    ...(authentication ? { authentication } : {}),
  });
}
