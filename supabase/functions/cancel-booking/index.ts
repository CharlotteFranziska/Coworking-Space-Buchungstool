// Edge Function: Buchung stornieren
// POST { bookingId } – Nutzer dürfen eigene, zukünftige Buchungen stornieren; Admins alle.
import { adminClient, getUser } from '../_shared/clients.ts'
import { corsHeaders, json } from '../_shared/http.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Methode nicht erlaubt.' }, 405)

  const user = await getUser(req)
  if (!user) return json({ error: 'Bitte zuerst anmelden.' }, 401)

  const body = await req.json().catch(() => ({}))
  if (typeof body.bookingId !== 'string' || !UUID.test(body.bookingId)) {
    return json({ error: 'Ungültige Buchungs-ID.' }, 422)
  }

  const db = adminClient()
  const [{ data: booking }, { data: profile }] = await Promise.all([
    db.from('bookings').select('*').eq('id', body.bookingId).maybeSingle(),
    db.from('profiles').select('role').eq('id', user.id).single(),
  ])
  const isAdmin = profile?.role === 'ADMIN'

  if (!booking || (booking.user_id !== user.id && !isAdmin)) {
    return json({ error: 'Buchung nicht gefunden.' }, 404)
  }
  if (booking.status === 'CANCELLED') return json({ error: 'Buchung ist bereits storniert.' }, 409)

  const today = new Date().toISOString().slice(0, 10)
  if (!isAdmin && booking.start_date <= today) {
    return json({ error: 'Begonnene Buchungen können nur vom Admin storniert werden.' }, 403)
  }

  const { data: updated, error } = await db
    .from('bookings')
    .update({ status: 'CANCELLED', cancelled_at: new Date().toISOString() })
    .eq('id', booking.id)
    .select('*, spaces(id, name, type), booking_equipment(equipment_id, quantity, equipment(name))')
    .single()
  if (error) return json({ error: 'Stornierung fehlgeschlagen.' }, 500)

  // Die Stornierungsmail verschickt die Datenbank über n8n (supabase/notifications.sql).
  return json({ booking: updated })
})
