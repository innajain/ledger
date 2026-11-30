'use server'

import { cache } from '@/lib/cache'
import { require_admin } from '@/app/_actions/auth'
import { ActionResult, ok } from '@/app/_actions/_result'
import { reportActionError } from '@/lib/action_error'
import { audit } from '@/lib/logger'

export async function flush_cache(): Promise<ActionResult> {
  try {
    const admin_id = await require_admin()
    await cache.flushall()
    audit('admin.flush_cache', admin_id)
    return ok(undefined, 'Cache flushed')
  } catch (err: unknown) {
    return reportActionError(err, { action: 'admin.flush_cache' })
  }
}
