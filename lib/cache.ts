import 'server-only'
import { MemoryCache } from './memory_cache'

// The app's one cache instance. It lives on globalThis so every Next bundle that loads this module
// shares the same keys.
const g = globalThis as unknown as { __cache?: MemoryCache }
export const cache = (g.__cache ??= new MemoryCache())
