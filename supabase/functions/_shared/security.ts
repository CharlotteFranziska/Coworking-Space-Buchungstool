import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

/** Prüft ein reCAPTCHA-v3-Token. Ohne RECAPTCHA_SECRET_KEY (lokale Entwicklung) wird übersprungen. */
export async function verifyRecaptcha(token: unknown, expectedAction: string): Promise<boolean> {
  const secret = Deno.env.get('RECAPTCHA_SECRET_KEY')
  if (!secret) return true
  if (typeof token !== 'string' || token.length === 0) return false
  const res = await fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token }),
  })
  const data = await res.json()
  return data.success === true && data.action === expectedAction && (data.score ?? 0) >= 0.5
}

/**
 * Einfaches Rate Limiting pro Nutzer anhand der eigenen Buchungen.
 * Für höhere Last später durch Upstash/Redis oder eine eigene rate_limits-Tabelle ersetzen.
 */
export async function isRateLimited(
  db: SupabaseClient,
  userId: string,
  { maxRequests = 5, windowMinutes = 10 } = {},
): Promise<boolean> {
  const since = new Date(Date.now() - windowMinutes * 60_000).toISOString()
  const { count, error } = await db
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since)
  if (error) throw error
  return (count ?? 0) >= maxRequests
}
