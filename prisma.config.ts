import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Not env(), which throws when it is unset: `prisma generate` runs in the build and needs no database.
    url: process.env.DATABASE_URL,
  },
})
