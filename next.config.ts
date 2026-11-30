import type { NextConfig } from 'next'
const nextConfig: NextConfig = {
  // Deploy builds (scripts/deploy.sh) ship a self-contained server with only the
  // node_modules it traces as needed. Local `bun run build` pairs with `bun run start`.
  output: process.env.NEXT_OUTPUT_STANDALONE === '1' ? 'standalone' : undefined,

  compress: true,
  poweredByHeader: false,

  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.16.*.*'],

  // The dev server otherwise prints every server action's arguments verbatim —
  // log_in's password, amounts, account names — into the terminal.
  logging: { serverFunctions: false },

  // Keep these server dependencies external to the server bundle.
  serverExternalPackages: ['pino', 'yahoo-finance2', 'web-push'],

  images: {
    formats: ['image/avif', 'image/webp'],
  },

  experimental: {
    // No `inlineCss`: it saved one round trip on a first visit but put the whole
    // stylesheet into every HTML response three times over (a <style> tag plus two copies
    // in the RSC payload, ~230 KB of a ~270 KB page), where a stylesheet file is fetched
    // once and then cached.
    optimizePackageImports: ['date-fns', 'date-fns-tz', 'recharts', 'lightweight-charts'],
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
        ],
      },
    ]
  },
}

export default nextConfig
