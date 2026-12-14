-- =============================================================================
-- Coworking Space – Buchungstool: komplettes Datenbankschema für Supabase
-- In Supabase: SQL Editor → New query → Inhalt einfügen → Run.
-- Das Skript ist idempotent: Es kann gefahrlos mehrfach ausgeführt werden.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- -----------------------------------------------------------------------------
-- 1. Aufzählungstypen
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SpaceType" AS ENUM ('DESK', 'MEETING_ROOM', 'PRIVATE_OFFICE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 2. Tabellen
-- -----------------------------------------------------------------------------

-- Ein Profil pro Supabase-Auth-Nutzer (wird beim Registrieren automatisch angelegt
-- und beim Löschen des Nutzers per Trigger entfernt). Bewusst ohne Fremdschlüssel auf
-- auth.users, damit Prisma das Schema ohne Zugriff auf das auth-Schema lesen kann.
CREATE TABLE IF NOT EXISTS public.profiles (
  id          UUID PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  full_name   TEXT,
  company     TEXT,
  phone       TEXT,
  role        "Role" NOT NULL DEFAULT 'USER',
  created_at  TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

-- Buchbare Arbeitsplätze und Räume.
CREATE TABLE IF NOT EXISTS public.spaces (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL UNIQUE,
  type         "SpaceType" NOT NULL,
  description  TEXT,
  location     TEXT,
  capacity     INTEGER NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

-- Ausleihbares Equipment (Monitor, Headset, …) mit verfügbarer Stückzahl.
CREATE TABLE IF NOT EXISTS public.equipment (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL UNIQUE,
  description     TEXT,
  total_quantity  INTEGER NOT NULL DEFAULT 1 CHECK (total_quantity >= 0),
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

-- Buchungen über einen Datumsbereich (start_date bis end_date, beide inklusive).
CREATE TABLE IF NOT EXISTS public.bookings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  space_id      UUID NOT NULL REFERENCES public.spaces (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  status        "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
  -- Einzelner Sitzplatz in einem Raum (1 … Kapazität). NULL = ganzer Platz/Raum gebucht.
  seat_number   INTEGER CHECK (seat_number >= 1),
  notes         TEXT,
  created_at    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  cancelled_at  TIMESTAMPTZ(6),
  CONSTRAINT bookings_valid_range CHECK (end_date >= start_date),
  CONSTRAINT bookings_max_length CHECK (end_date - start_date < 92)
);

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

-- Welches Equipment in welcher Menge zu einer Buchung gehört.
CREATE TABLE IF NOT EXISTS public.booking_equipment (
  booking_id    UUID NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE ON UPDATE CASCADE,
  equipment_id  UUID NOT NULL REFERENCES public.equipment (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  quantity      INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  PRIMARY KEY (booking_id, equipment_id)
);

-- Vom Admin gepflegte Sperrzeiten (Wartung, Events, Feiertage …).
CREATE TABLE IF NOT EXISTS public.availability_blocks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id    UUID NOT NULL REFERENCES public.spaces (id) ON DELETE CASCADE ON UPDATE CASCADE,
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  reason      TEXT,
  created_at  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT availability_blocks_valid_range CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS bookings_space_id_start_date_end_date_idx ON public.bookings (space_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS bookings_user_id_idx ON public.bookings (user_id);
CREATE INDEX IF NOT EXISTS booking_equipment_equipment_id_idx ON public.booking_equipment (equipment_id);
CREATE INDEX IF NOT EXISTS availability_blocks_space_id_start_date_end_date_idx ON public.availability_blocks (space_id, start_date, end_date);

-- -----------------------------------------------------------------------------
-- 3. Funktionen und Trigger
-- -----------------------------------------------------------------------------

-- Profil automatisch für neue Auth-Nutzer anlegen.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Profil (und damit dessen Buchungen) entfernen, wenn der Auth-Nutzer gelöscht wird.
CREATE OR REPLACE FUNCTION public.handle_deleted_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.profiles WHERE id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_deleted ON auth.users;
CREATE TRIGGER on_auth_user_deleted
  AFTER DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_deleted_user();

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'ADMIN');
$$;

-- Buchungen in gesperrten Zeiträumen ablehnen.
CREATE OR REPLACE FUNCTION public.check_availability_block()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'CANCELLED' AND EXISTS (
    SELECT 1 FROM public.availability_blocks b
    WHERE b.space_id = NEW.space_id
      AND daterange(b.start_date, b.end_date, '[]') && daterange(NEW.start_date, NEW.end_date, '[]')
  ) THEN
    RAISE EXCEPTION 'Space is blocked in the requested period' USING ERRCODE = 'P0001', HINT = 'SPACE_BLOCKED';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_check_availability_block ON public.bookings;
CREATE TRIGGER bookings_check_availability_block
  BEFORE INSERT OR UPDATE OF start_date, end_date, space_id, status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.check_availability_block();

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

-- Equipment nicht öfter vergeben als vorhanden (Prüfung pro Tag des Buchungszeitraums).
CREATE OR REPLACE FUNCTION public.check_equipment_availability()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_total   integer;
  v_used    integer;
BEGIN
  SELECT * INTO v_booking FROM public.bookings WHERE id = NEW.booking_id;
  IF v_booking.status = 'CANCELLED' THEN RETURN NEW; END IF;

  -- Zeile sperren, damit parallele Buchungen dasselbe Equipment nicht gleichzeitig vergeben.
  SELECT total_quantity INTO v_total FROM public.equipment
  WHERE id = NEW.equipment_id AND is_active FOR UPDATE;
  IF v_total IS NULL THEN
    RAISE EXCEPTION 'Equipment not available' USING ERRCODE = 'P0001', HINT = 'EQUIPMENT_UNAVAILABLE';
  END IF;

  SELECT COALESCE(MAX(day_used), 0) INTO v_used FROM (
    SELECT SUM(be.quantity) AS day_used
    FROM generate_series(v_booking.start_date, v_booking.end_date, interval '1 day') AS d
    JOIN public.bookings b
      ON d::date BETWEEN b.start_date AND b.end_date AND b.status <> 'CANCELLED' AND b.id <> NEW.booking_id
    JOIN public.booking_equipment be
      ON be.booking_id = b.id AND be.equipment_id = NEW.equipment_id
    GROUP BY d
  ) AS usage_per_day;

  IF v_used + NEW.quantity > v_total THEN
    RAISE EXCEPTION 'Equipment not available' USING ERRCODE = 'P0001', HINT = 'EQUIPMENT_UNAVAILABLE';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS booking_equipment_check_availability ON public.booking_equipment;
CREATE TRIGGER booking_equipment_check_availability
  BEFORE INSERT OR UPDATE ON public.booking_equipment
  FOR EACH ROW EXECUTE FUNCTION public.check_equipment_availability();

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

-- Freie Stückzahl je Equipment im Zeitraum (kleinster freier Bestand über alle Tage).
CREATE OR REPLACE FUNCTION public.get_equipment_availability(range_start date, range_end date)
RETURNS TABLE (equipment_id uuid, available integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.id,
         GREATEST(e.total_quantity - COALESCE((
           SELECT MAX(day_used) FROM (
             SELECT SUM(be.quantity) AS day_used
             FROM generate_series(range_start, range_end, interval '1 day') AS d
             JOIN public.bookings b ON d::date BETWEEN b.start_date AND b.end_date AND b.status <> 'CANCELLED'
             JOIN public.booking_equipment be ON be.booking_id = b.id AND be.equipment_id = e.id
             GROUP BY d
           ) AS usage_per_day
         ), 0), 0)::integer
  FROM public.equipment e
  WHERE e.is_active;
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
REVOKE ALL ON FUNCTION public.get_equipment_availability(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_equipment_availability(date, date) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spaces              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_equipment   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_blocks ENABLE ROW LEVEL SECURITY;

-- Profile: eigenes Profil lesen und Kontaktdaten ändern, Admins sehen alle. Rolle nicht änderbar.
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (full_name, company, phone) ON public.profiles TO authenticated;

-- Plätze: aktive für alle sichtbar, Pflege nur durch Admins.
DROP POLICY IF EXISTS spaces_select_active ON public.spaces;
CREATE POLICY spaces_select_active ON public.spaces
  FOR SELECT TO anon, authenticated USING (is_active OR public.is_admin());
DROP POLICY IF EXISTS spaces_admin_write ON public.spaces;
CREATE POLICY spaces_admin_write ON public.spaces
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Equipment: aktives für alle sichtbar, Pflege nur durch Admins.
DROP POLICY IF EXISTS equipment_select_active ON public.equipment;
CREATE POLICY equipment_select_active ON public.equipment
  FOR SELECT TO anon, authenticated USING (is_active OR public.is_admin());
DROP POLICY IF EXISTS equipment_admin_write ON public.equipment;
CREATE POLICY equipment_admin_write ON public.equipment
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Buchungen: Nutzer sehen nur eigene, Admins alle. Anlegen/Stornieren nur über Edge Functions.
DROP POLICY IF EXISTS bookings_select_own_or_admin ON public.bookings;
CREATE POLICY bookings_select_own_or_admin ON public.bookings
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS bookings_admin_update ON public.bookings;
CREATE POLICY bookings_admin_update ON public.bookings
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Gebuchtes Equipment: sichtbar wie die zugehörige Buchung, Änderungen nur durch Admins.
DROP POLICY IF EXISTS booking_equipment_select ON public.booking_equipment;
CREATE POLICY booking_equipment_select ON public.booking_equipment
  FOR SELECT TO authenticated USING (
    public.is_admin() OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.user_id = auth.uid())
  );
DROP POLICY IF EXISTS booking_equipment_admin_write ON public.booking_equipment;
CREATE POLICY booking_equipment_admin_write ON public.booking_equipment
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Sperrzeiten: lesbar für alle, Pflege nur durch Admins.
DROP POLICY IF EXISTS availability_blocks_select ON public.availability_blocks;
CREATE POLICY availability_blocks_select ON public.availability_blocks
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS availability_blocks_admin_write ON public.availability_blocks;
CREATE POLICY availability_blocks_admin_write ON public.availability_blocks
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 5. Beispieldaten (optional – Abschnitt löschen, falls nicht gewünscht)
-- -----------------------------------------------------------------------------
INSERT INTO public.spaces (name, type, description, location, capacity) VALUES
  ('Flex Desk 1',        'DESK',           'Offener Arbeitsplatz, Fensterseite',          'Großraum, 1. OG', 1),
  ('Flex Desk 2',        'DESK',           'Offener Arbeitsplatz',                        'Großraum, 1. OG', 1),
  ('Flex Desk 3',        'DESK',           'Offener Arbeitsplatz, nahe Küche',            'Großraum, 1. OG', 1),
  ('Fixed Desk A',       'DESK',           'Fester Schreibtisch mit Rollcontainer',       'Ruhezone, 2. OG', 1),
  ('Meetingraum Alster', 'MEETING_ROOM',   'Bildschirm und Whiteboard',                   '2. OG',           8),
  ('Meetingraum Elbe',   'MEETING_ROOM',   'Videokonferenz-Ausstattung',                  '2. OG',           4),
  ('Private Office 1',   'PRIVATE_OFFICE', 'Abschließbares Büro',                         '3. OG',           3)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.equipment (name, description, total_quantity) VALUES
  ('Monitor 27"',         'Externer Monitor mit USB-C-Anschluss', 6),
  ('Headset',             'Kabelloses Headset mit Mikrofon',      4),
  ('Webcam',              'Full-HD-Webcam',                       3),
  ('Tastatur & Maus',     'Kabelloses Set',                       6),
  ('Laptop-Ständer',      'Höhenverstellbar',                     8),
  ('Spind',               'Abschließbarer Spind für den Tag',     10)
ON CONFLICT (name) DO NOTHING;

-- Admin festlegen (nach der ersten Registrierung, E-Mail anpassen und Zeile ausführen):
-- UPDATE public.profiles SET role = 'ADMIN' WHERE email = 'deine@adresse.de';
