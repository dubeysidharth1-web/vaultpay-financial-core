import { runQuery } from '../db.js';

export function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req?.ip || req?.socket?.remoteAddress || 'unknown';
}

export function logAudit({
  req = null,
  actorUser = null,
  action,
  resourceType = null,
  resourceId = null,
  statusCode = 200,
  metadata = {},
}) {
  const user = actorUser || req?.user || null;
  const ip = req ? getClientIp(req) : metadata?.ip || 'system';
  try {
    runQuery(
      `INSERT INTO audit_logs (
        actor_user_id, actor_email, actor_role, action, resource_type, resource_id, status_code, ip_address, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user?.id ?? null,
        user?.email ?? null,
        user?.role ?? 'anonymous',
        action,
        resourceType,
        resourceId != null ? String(resourceId) : null,
        statusCode,
        ip,
        JSON.stringify(metadata || {}),
      ]
    );
  } catch (err) {
    console.error('[AUDIT] Failed to write audit log:', err.message);
  }

  const level = statusCode >= 400 ? 'WARN' : 'INFO';
  console.log(
    `[AUDIT:${level}] ${action} | actor=${user?.email || 'anonymous'} (${user?.role || 'none'}) | resource=${resourceType || '-'}:${resourceId ?? '-'} | status=${statusCode}`
  );
}
