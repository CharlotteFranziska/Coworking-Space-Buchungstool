import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** null, solange keine Supabase-Zugangsdaten gesetzt sind – dann läuft die App im Demo-Modus. */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null
