import { createClient } from '@supabase/supabase-js'
import type { BookingApi } from './api'
import { createMockApi } from './mockApi'
import { createSupabaseApi } from './supabaseApi'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Ohne Supabase-Zugangsdaten läuft die App im Demo-Modus (Daten nur im Browser). */
export const isDemoMode = !url || !anonKey

/** Standard-API der App: Supabase, falls konfiguriert – sonst Demo-Daten im Browser. */
export const defaultApi: BookingApi = url && anonKey ? createSupabaseApi(createClient(url, anonKey)) : createMockApi()

/**
 * Öffentliche Demo-Zugänge der Live-Demo (stehen auch in der README).
 * Die Konten legt supabase/demo.sql an. Mails an diese Adressen werden nicht verschickt,
 * und ein pg_cron-Job setzt Passwörter und Beispieldaten jede Nacht zurück.
 */
export const DEMO_ACCOUNTS = [
  { label: 'Kunde', email: 'demo@example.com', password: 'Demo-Coworking-2026' },
  { label: 'Admin', email: 'demo-admin@example.com', password: 'Demo-Admin-2026' },
] as const
