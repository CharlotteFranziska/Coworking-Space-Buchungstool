import 'dotenv/config'
import { defineConfig } from 'prisma/config'

// Prisma verwaltet das Datenbankschema und die Migrationen.
// DATABASE_URL = Supabase-Connection-String (Settings → Database → Connection string, "Session pooler" oder direkt).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
})
