import 'server-only'
import { z } from 'zod'

// `next build` loads this file but never connects to the database or signs anything, so the
// required values may be missing then. Everywhere else a missing one is an error.
const isBuild = process.env.NEXT_PHASE === 'phase-production-build'
const required = (name: string) => (isBuild ? z.string().default('') : z.string().min(1, `${name} is required`))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: required('DATABASE_URL'),
  JWT_SECRET: required('JWT_SECRET'),
  CRON_SECRET: z.string().min(1).optional(),

  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z.string().min(1).default('mailto:admin@ledger.local'),

  // Attachments live on disk under this directory (lib/blob_store.ts).
  BLOB_FS_DIR: z.string().min(1).default('./.data/blobs'),

  // The deployed commit (scripts/deploy.sh writes it into each release's .env.production); tags
  // the MCP serverInfo version and every log line so they say which release answered.
  GIT_COMMIT_SHA: z.string().min(1).optional(),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  const issues = parsed.error.issues.map(i => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
  throw new Error(`Invalid environment variables:\n${issues}`)
}

export const env = parsed.data
export const isProd = () => env.NODE_ENV === 'production'
export const isDev = () => env.NODE_ENV === 'development'
