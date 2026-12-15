// Edge Function: Buchung anlegen
// POST { spaceId, startDate, endDate, notes?, equipment?: [{ equipmentId, quantity }], seatNumber?, recaptchaToken? }
import { supportsSeatBooking, validateBookingRequest, type EquipmentSelection } from '../_shared/booking-rules.ts'
import { adminClient, getUser } from '../_shared/clients.ts'
import { corsHeaders, json } from '../_shared/http.ts'
import { isRateLimited, verifyRecaptcha } from '../_shared/security.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Methode nicht erlaubt.' }, 405)

  const user = await getUser(req)
  if (!user) return json({ error: 'Bitte zuerst anmelden.' }, 401)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Ungültiges JSON.' }, 400)
  }

  const errors = validateBookingRequest(body)
  if (errors.length > 0) return json({ error: errors.join(' '), errors }, 422)

  if (!(await verifyRecaptcha(body.recaptchaToken, 'booking'))) {
    return json({ error: 'reCAPTCHA-Prüfung fehlgeschlagen.' }, 403)
  }

  const db = adminClient()
  if (await isRateLimited(db, user.id)) {
    return json({ error: 'Zu viele Buchungen in kurzer Zeit. Bitte später erneut versuchen.' }, 429)
  }

  const { data: space } = await db
    .from('spaces')
    .select('id, name, type, capacity, is_active')
    .eq('id', body.spaceId)
    .maybeSingle()
  if (!space || !space.is_active) return json({ error: 'Arbeitsplatz nicht gefunden.' }, 404)

  // Optional: einzelner Sitzplatz in einem Raum (ohne Angabe wird der ganze Raum gebucht).
  const seatNumber = typeof body.seatNumber === 'number' ? body.seatNumber : null
  if (seatNumber !== null && (!supportsSeatBooking(space) || seatNumber > space.capacity)) {
    return json({ error: 'Diesen Sitzplatz gibt es in diesem Raum nicht.' }, 422)
  }

  // Buchung und Equipment werden in einer Transaktion angelegt (SQL-Funktion create_booking).
  // Die endgültige Verfügbarkeitsprüfung macht die Datenbank (Exclusion Constraint + Trigger),
  // damit auch gleichzeitige Anfragen keine Doppelbuchung erzeugen können.
  const equipment = (body.equipment as EquipmentSelection[] | undefined) ?? []
  const params: Record<string, unknown> = {
    p_user_id: user.id,
    p_space_id: space.id,
    p_start_date: body.startDate,
    p_end_date: body.endDate,
    p_notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
    p_equipment: equipment.map((e) => ({ equipment_id: e.equipmentId, quantity: e.quantity })),
  }
  // Nur mitschicken, wenn ein Sitzplatz gewählt ist: So funktionieren Raum- und Tischbuchungen
  // auch mit einer Datenbank ohne Migration 1_seat_booking.
  if (seatNumber !== null) params.p_seat_number = seatNumber
  const { data: booking, error } = await db.rpc('create_booking', params)

  if (error) {
    if (error.code === '23P01') {
      const message = seatNumber === null ? 'Der Zeitraum ist bereits belegt.' : 'Dieser Sitzplatz ist im Zeitraum bereits belegt.'
      return json({ error: message }, 409)
    }
    if (error.hint === 'SEAT_INVALID') return json({ error: 'Diesen Sitzplatz gibt es in diesem Raum nicht.' }, 422)
    if (error.hint === 'SPACE_BLOCKED') return json({ error: 'Der Platz ist in diesem Zeitraum gesperrt.' }, 409)
    if (error.hint === 'EQUIPMENT_UNAVAILABLE') {
      return json({ error: 'Das gewählte Equipment ist im Zeitraum nicht mehr ausreichend verfügbar.' }, 409)
    }
    if (error.code === '23503') return json({ error: 'Unbekanntes Equipment ausgewählt.' }, 422)
    // Fehlt die Funktion mit Sitzplatz-Parameter, ist die Migration 1_seat_booking noch nicht eingespielt.
    if (error.code === 'PGRST202') {
      console.error('create_booking ohne p_seat_number gefunden: Migration 1_seat_booking ausführen.', error)
      return json({ error: 'Einzelne Sitzplätze sind noch nicht freigeschaltet. Bitte den ganzen Raum buchen.' }, 503)
    }
    console.error(error)
    return json({ error: 'Buchung konnte nicht gespeichert werden.' }, 500)
  }

  // Vollständige Buchung inkl. Equipment-Namen für die Antwort laden.
  // Bestätigungs- und Admin-Mails verschickt die Datenbank über n8n (supabase/notifications.sql).
  const { data: full } = await db
    .from('bookings')
    .select('*, spaces(id, name, type), booking_equipment(equipment_id, quantity, equipment(name))')
    .eq('id', booking.id)
    .single()

  const result = full ?? booking
  return json({ booking: result }, 201)
})
