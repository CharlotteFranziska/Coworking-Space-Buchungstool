-- =============================================================================
-- Migration 1: Sitzplatzbuchung – einzelne Plätze in Räumen buchen
-- In Supabase: SQL Editor → New query → Inhalt einfügen → Run.
-- Idempotent und abwärtskompatibel: Bestehende Buchungen gelten weiter als Buchung des ganzen
-- Raums, ältere Aufrufe von create_booking (ohne Sitzplatz) funktionieren unverändert.
-- supabase/schema.sql enthält denselben Stand für Neuinstallationen.
-- =============================================================================

-- Upgrade bestehender Datenbanken (vor der Sitzplatzbuchung angelegt): Spalte nachrüsten.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS seat_number INTEGER CHECK (seat_number >= 1);

-- Doppelbuchungsschutz: Zwei aktive Buchungen desselben Platzes dürfen sich nie überschneiden.
-- Sitzplätze werden als Zahlenbereich verglichen: Platz 3 = [3,3], ganzer Raum = [1,∞).
-- So kollidieren zwei Buchungen desselben Sitzplatzes und jede Sitzplatzbuchung mit einer
-- Buchung des ganzen Raums, verschiedene Sitzplätze im selben Raum aber nicht.
-- Greift auch bei gleichzeitigen Anfragen (Fehlercode 23P01).
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_no_overlap;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
  space_id WITH =,
  daterange(start_date, end_date, '[]') WITH &&,
  (CASE WHEN seat_number IS NULL THEN int4range(1, NULL) ELSE int4range(seat_number, seat_number, '[]') END) WITH &&
) WHERE (status <> 'CANCELLED');

-- Sitzplatz nur in Räumen mit mehreren Plätzen und höchstens bis zur Kapazität.
CREATE OR REPLACE FUNCTION public.check_seat_number()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.seat_number IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.spaces s
    WHERE s.id = NEW.space_id AND s.type <> 'DESK' AND s.capacity > 1 AND NEW.seat_number <= s.capacity
  ) THEN
    RAISE EXCEPTION 'Seat does not exist in this space' USING ERRCODE = 'P0001', HINT = 'SEAT_INVALID';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_check_seat_number ON public.bookings;
CREATE TRIGGER bookings_check_seat_number
  BEFORE INSERT OR UPDATE OF seat_number, space_id ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.check_seat_number();

-- Belegte Zeiträume ohne personenbezogene Daten (für die Verfügbarkeitsanzeige).
-- seat_number NULL = ganzer Platz belegt (Raumbuchung oder Sperrzeit).
-- DROP nötig, weil sich die Rückgabespalten geändert haben (seat_number).
DROP FUNCTION IF EXISTS public.get_occupied_ranges(date, date);
CREATE FUNCTION public.get_occupied_ranges(range_start date, range_end date)
RETURNS TABLE (space_id uuid, start_date date, end_date date, seat_number integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT b.space_id, b.start_date, b.end_date, b.seat_number
  FROM public.bookings b
  WHERE b.status <> 'CANCELLED'
    AND daterange(b.start_date, b.end_date, '[]') && daterange(range_start, range_end, '[]')
  UNION ALL
  SELECT a.space_id, a.start_date, a.end_date, NULL::integer
  FROM public.availability_blocks a
  WHERE daterange(a.start_date, a.end_date, '[]') && daterange(range_start, range_end, '[]');
$$;

-- Buchung inklusive Equipment in einer Transaktion anlegen.
-- Nur für die Edge Function (Service Role) freigegeben, nicht direkt für Clients.
-- p_seat_number steht hinten und ist optional, damit ältere Aufrufe (6 Parameter) weiter funktionieren.
DROP FUNCTION IF EXISTS public.create_booking(uuid, uuid, date, date, text, jsonb);
CREATE OR REPLACE FUNCTION public.create_booking(
  p_user_id uuid,
  p_space_id uuid,
  p_start_date date,
  p_end_date date,
  p_notes text DEFAULT NULL,
  p_equipment jsonb DEFAULT '[]'::jsonb,
  p_seat_number integer DEFAULT NULL
)
RETURNS public.bookings LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_item    jsonb;
BEGIN
  INSERT INTO public.bookings (user_id, space_id, start_date, end_date, seat_number, notes, status)
  VALUES (p_user_id, p_space_id, p_start_date, p_end_date, p_seat_number, p_notes, 'CONFIRMED')
  RETURNING * INTO v_booking;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_equipment, '[]'::jsonb)) LOOP
    INSERT INTO public.booking_equipment (booking_id, equipment_id, quantity)
    VALUES (v_booking.id, (v_item ->> 'equipment_id')::uuid, COALESCE((v_item ->> 'quantity')::integer, 1));
  END LOOP;

  RETURN v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking(uuid, uuid, date, date, text, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking(uuid, uuid, date, date, text, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.get_occupied_ranges(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_occupied_ranges(date, date) TO anon, authenticated;

-- Mail-Nutzdaten um den Sitzplatz ergänzen (nur, wenn supabase/notifications.sql eingerichtet ist).
DO $migration$
BEGIN
  IF to_regnamespace('private') IS NOT NULL AND to_regprocedure('private.booking_payload(uuid, text)') IS NOT NULL THEN
    EXECUTE $payload$
-- Baut die Nutzdaten für n8n: Buchung, Platz, Kunde, Equipment, Admin- und Absenderadresse.
CREATE OR REPLACE FUNCTION private.booking_payload(p_booking_id uuid, p_event text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'event',        p_event,
    'booking',      jsonb_build_object(
                      'id', b.id, 'start_date', b.start_date, 'end_date', b.end_date,
                      'status', b.status, 'notes', b.notes, 'seat_number', b.seat_number),
    -- Bei Sitzplatzbuchungen steht der Platz direkt im Namen („Meetingraum Alster, Platz 3“),
    -- so zeigen die Mails ihn ohne Änderung am n8n-Workflow an.
    'space',        jsonb_build_object('id', s.id, 'type', s.type, 'location', s.location,
                      'name', s.name || COALESCE(', Platz ' || b.seat_number, '')),
    'user',         jsonb_build_object('email', p.email, 'full_name', p.full_name),
    'equipment',    COALESCE((
                      SELECT jsonb_agg(be.quantity || '× ' || e.name ORDER BY e.name)
                      FROM public.booking_equipment be
                      JOIN public.equipment e ON e.id = be.equipment_id
                      WHERE be.booking_id = b.id), '[]'::jsonb),
    'admin_email',  private.setting('admin_email'),
    'sender_email', private.setting('sender_email')
  )
  FROM public.bookings b
  JOIN public.spaces s ON s.id = b.space_id
  JOIN public.profiles p ON p.id = b.user_id
  WHERE b.id = p_booking_id;
$$;
    $payload$;
  END IF;
END;
$migration$;
