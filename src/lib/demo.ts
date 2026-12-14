/**
 * Öffentliche Demo-Zugänge der Live-Demo (stehen auch in der README).
 * Die Konten legt supabase/demo.sql an. Mails an diese Adressen werden nicht verschickt,
 * und ein pg_cron-Job setzt Passwörter und Beispieldaten jede Nacht zurück.
 */
export const DEMO_ACCOUNTS = [
  { label: 'Kunde', email: 'demo@example.com', password: 'Demo-Coworking-2026' },
  { label: 'Admin', email: 'demo-admin@example.com', password: 'Demo-Admin-2026' },
] as const
