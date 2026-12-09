import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!

/**
 * Liest einen Schlüssel aus den Standard-Secrets von Supabase.
 * Neue Projekte: SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS (JSON, Schlüssel "default").
 * Ältere Projekte: SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.
 */
function readKey(jsonVar: string, legacyVar: string): string {
  const json = Deno.env.get(jsonVar)
  if (json) {
    try {
      const keys = JSON.parse(json) as Record<string, string>
      const key = keys['default'] ?? Object.values(keys)[0]
      if (key) return key
    } catch {
      // ungültiges JSON → Fallback auf den Legacy-Schlüssel
    }
  }
  const legacy = Deno.env.get(legacyVar)
  if (!legacy) throw new Error(`Weder ${jsonVar} noch ${legacyVar} ist gesetzt.`)
  return legacy
}

/** Client mit Secret-Key (Service Role) – umgeht RLS, nur serverseitig verwenden. */
export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, readKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  })
}

/** Liest den eingeloggten Nutzer aus dem Authorization-Header. */
export async function getUser(req: Request): Promise<User | null> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return null
  const client = createClient(SUPABASE_URL, readKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
    auth: { persistSession: false },
  })
  const { data, error } = await client.auth.getUser(authHeader.slice('Bearer '.length))
  return error ? null : data.user
}
