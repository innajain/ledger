import 'server-only'
import { PrismaClient } from '@/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import 'dotenv/config'
import { env, isDev, isProd } from './env'

// One client per process. In dev it is kept on globalThis so hot reloads reuse it instead of
// opening a new pool each time.
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
    log: isDev() ? ['error', 'warn'] : ['error'],
  })

if (!isProd()) globalForPrisma.prisma = prisma
