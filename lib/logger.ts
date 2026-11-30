import 'server-only'
import { createHash } from 'node:crypto'
import pino from 'pino'
import { isDev } from './env'

export const logger = pino({
  level: process.env.LEDGER_LOG_LEVEL ?? (isDev() ? 'debug' : 'info'),
  base: {
    service: 'ledger',
    environment: process.env.NODE_ENV,
    release: process.env.GIT_COMMIT_SHA,
  },
  redact: {
    paths: [
      'authorization',
      'cookie',
      'password',
      'password_hash',
      'current_password',
      'new_password',
      'token',
      'access_token',
      'refresh_token',
      'id_token',
      'secret',
      'auth',
      'p256dh',
      '*.authorization',
      '*.cookie',
      '*.password',
      '*.password_hash',
      '*.current_password',
      '*.new_password',
      '*.token',
      '*.access_token',
      '*.refresh_token',
      '*.id_token',
      '*.secret',
      '*.auth',
      '*.p256dh',
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers.set-cookie',
      'req.body.password',
      'req.body.current_password',
      'req.body.new_password',
    ],
    censor: '[Redacted]',
  },
  ...(isDev()
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
        },
      }
    : {}),
})

type AuditValue = string | number | boolean | null | undefined

export function auditRef(id: string): string {
  return createHash('sha256').update(id).digest('hex').slice(0, 16)
}

export function audit(action: string, actor_id?: string, details: Record<string, AuditValue> = {}): void {
  logger.info(
    {
      event: 'audit',
      action,
      outcome: 'success',
      ...(actor_id ? { actor_ref: auditRef(actor_id) } : {}),
      ...details,
    },
    `audit: ${action}`,
  )
}
