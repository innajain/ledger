// Next runs this once when the server starts. A missing or invalid setting (lib/env.ts) stops
// the server here; if this only threw, Next would log it, keep listening and fail every request.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      await import('@/lib/env')
    } catch (error) {
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    }
  }
}
