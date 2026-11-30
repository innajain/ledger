import 'server-only'
import { env } from '@/lib/env'
import { FsBlobStore, safe_filename } from '@/lib/blob_fs'
import { randomBytes } from 'node:crypto'

// One place that knows where attachment bytes live: files on the local disk under BLOB_FS_DIR.
// Files are served only through the authenticated /api/attachments/<id> and /api/files/<pathname>
// routes, never directly. Callers deal in { url, pathname } exactly as the transaction_attachment
// table stores them.

export type BlobRef = { url: string; pathname: string }

const g = globalThis as unknown as { __blob_fs?: FsBlobStore }
const fs_store = () => (g.__blob_fs ??= new FsBlobStore(env.BLOB_FS_DIR))

const FS_URL_PREFIX = '/api/files/'
const fs_url = (pathname: string) => `${FS_URL_PREFIX}${pathname}`
// Per-user prefix: the files route can tell whose file a pathname is without a database row,
// which is what lets an upload be previewed before the attachment record exists.
export const fs_user_prefix = (user_id: string) => `attachments/${user_id}/`

export async function put_attachment(opts: { user_id: string; filename: string; body: Buffer }): Promise<BlobRef> {
  const pathname = `${fs_user_prefix(opts.user_id)}${Date.now()}-${randomBytes(4).toString('hex')}-${safe_filename(opts.filename)}`
  await fs_store().put(pathname, opts.body)
  return { url: fs_url(pathname), pathname }
}

// The whole file, or null when it is missing.
export async function read_attachment(ref: BlobRef): Promise<Buffer | null> {
  return fs_store().read(ref.pathname)
}

// A stored url -> its pathname on disk. Attachments copied over from the old hosting still carry
// their original https url (the path of that url is the pathname); newer ones carry
// /api/files/<pathname>.
function fs_pathname_of(u: string): string {
  if (u.startsWith(FS_URL_PREFIX)) return u.slice(FS_URL_PREFIX.length)
  if (/^https?:\/\//.test(u)) {
    try {
      return decodeURIComponent(new URL(u).pathname.slice(1))
    } catch {
      return u
    }
  }
  return u
}

// Accepts the stored url or a bare pathname (the orphan cleanup passes pathnames).
export async function delete_blobs(urls_or_pathnames: string[]): Promise<void> {
  if (urls_or_pathnames.length === 0) return
  await fs_store().del(urls_or_pathnames.map(fs_pathname_of))
}

export async function list_blobs(): Promise<{ pathname: string; uploadedAt: Date }[]> {
  return fs_store().list()
}

// May this url/pathname be saved as an attachment of `user_id`? (Reference sent back by the browser.)
export async function is_trusted_blob_ref(url: string, pathname: string, user_id: string): Promise<boolean> {
  if (!pathname || pathname.includes('..')) return false
  return pathname.startsWith(fs_user_prefix(user_id)) && url === fs_url(pathname) && (await fs_store().exists(pathname))
}
