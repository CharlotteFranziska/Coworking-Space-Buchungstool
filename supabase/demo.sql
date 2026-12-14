-- =============================================================================
-- Coworking Space – öffentliche Live-Demo (Demo-Kunde + Demo-Admin)
-- Voraussetzung: supabase/schema.sql (und optional supabase/notifications.sql) wurden ausgeführt
-- und die beiden Demo-Konten existieren unter Authentication → Users (siehe README, „Live-Demo“).
-- In Supabase: SQL Editor → New query → Inhalt einfügen → Run. Idempotent.
--
-- Was das Skript macht:
--   1. Merkt sich die Demo-Konten in private.demo_accounts (Passwörter sind öffentlich, stehen in der README).
--   2. Schützt die Konten: Passwort und E-Mail lassen sich über die API nicht ändern.
--   3. Verschickt keine Mails für Demo-Konten (die Adressen sind nicht zustellbar).
--   4. Setzt jede Nacht um 03:00 UTC Beispieldaten, Demo-Buchungen und Demo-Konten zurück (pg_cron).
--
-- Der Demo-Admin hat echte Admin-Rechte, damit Besucher den Verwaltungsbereich ausprobieren können.
-- Was er ändert (Plätze, Equipment, Sperrzeiten, Stornos), stellt der nächtliche Reset wieder her.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Demo-Konten – müssen zu den Konten unter Authentication → Users passen
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.demo_accounts (
  email      TEXT PRIMARY KEY,
  password   TEXT NOT NULL,
  full_name  TEXT NOT NULL,
  role       "Role" NOT NULL
);

INSERT INTO private.demo_accounts (email, password, full_name, role) VALUES
  ('demo@example.com',       'Demo-Coworking-2026', 'Demo Kunde', 'USER'),
  ('demo-admin@example.com', 'Demo-Admin-2026',     'Demo Admin', 'ADMIN')
ON CONFLICT (email) DO UPDATE
  SET password = EXCLUDED.password, full_name = EXCLUDED.full_name, role = EXCLUDED.role;

CREATE OR REPLACE FUNCTION private.is_demo_email(p_email text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM private.demo_accounts WHERE lower(email) = lower(p_email));
$$;

-- -----------------------------------------------------------------------------
-- 2. Demo-Konten schützen
-- Über die Auth-API (Rolle supabase_auth_admin) darf niemand Passwort oder E-Mail eines
-- Demo-Kontos ändern. Der SQL Editor und pg_cron laufen als postgres und dürfen das weiterhin.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.protect_demo_accounts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF session_user = 'supabase_auth_admin' AND private.is_demo_email(OLD.email) THEN
    NEW.email              := OLD.email;
    NEW.encrypted_password := OLD.encrypted_password;
    NEW.phone              := OLD.phone;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_demo_accounts ON auth.users;
CREATE TRIGGER protect_demo_accounts
  BEFORE UPDATE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.protect_demo_accounts();

-- -----------------------------------------------------------------------------
-- 3. Keine Mails für Demo-Konten
-- Verwirft Ereignisse in der Mail-Warteschlange (supabase/notifications.sql), deren Kunde
-- ein Demo-Konto ist. Ohne notifications.sql wird dieser Schritt übersprungen.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.skip_demo_notifications()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF private.is_demo_email(NEW.payload -> 'user' ->> 'email') THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF to_regclass('private.notification_events') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS skip_demo_notifications ON private.notification_events;
    CREATE TRIGGER skip_demo_notifications
      BEFORE INSERT ON private.notification_events
      FOR EACH ROW EXECUTE FUNCTION private.skip_demo_notifications();
    -- Schon vorgemerkte Demo-Mails nicht mehr senden
    DELETE FROM private.notification_events
    WHERE status = 'pending' AND private.is_demo_email(payload -> 'user' ->> 'email');
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Nächtlicher Reset
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.reset_demo_data()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_today       date := (now() AT TIME ZONE 'Europe/Berlin')::date;
  v_demo_user   uuid;
  v_space_names text[] := ARRAY['Flex Desk 1', 'Flex Desk 2', 'Flex Desk 3', 'Fixed Desk A',
                                'Meetingraum Alster', 'Meetingraum Elbe', 'Private Office 1'];
  v_equip_names text[] := ARRAY['Monitor 27"', 'Headset', 'Webcam', 'Tastatur & Maus', 'Laptop-Ständer', 'Spind'];
BEGIN
  -- 4.1 Demo-Konten: Passwort, Bestätigung, Profil und Rolle wiederherstellen
  UPDATE auth.users u
  SET encrypted_password = extensions.crypt(d.password, extensions.gen_salt('bf')),
      email_confirmed_at = COALESCE(u.email_confirmed_at, now()),
      email_change       = '',
      banned_until       = NULL
  FROM private.demo_accounts d
  WHERE lower(u.email) = lower(d.email);

  UPDATE public.profiles p
  SET full_name = d.full_name, company = 'Demo', phone = NULL, role = d.role
  FROM private.demo_accounts d
  WHERE lower(p.email) = lower(d.email);

  -- 4.2 Buchungen der Demo-Konten löschen
  DELETE FROM public.bookings b
  USING public.profiles p
  WHERE p.id = b.user_id AND private.is_demo_email(p.email);

  -- 4.3 Plätze: vom Demo-Admin angelegte entfernen, Beispielplätze wiederherstellen
  DELETE FROM public.bookings b
  USING public.spaces s
  WHERE s.id = b.space_id AND s.name <> ALL (v_space_names);
  DELETE FROM public.spaces WHERE name <> ALL (v_space_names);

  INSERT INTO public.spaces (name, type, description, location, capacity, is_active) VALUES
    ('Flex Desk 1',        'DESK',           'Offener Arbeitsplatz, Fensterseite',    'Großraum, 1. OG', 1, true),
    ('Flex Desk 2',        'DESK',           'Offener Arbeitsplatz',                  'Großraum, 1. OG', 1, true),
    ('Flex Desk 3',        'DESK',           'Offener Arbeitsplatz, nahe Küche',      'Großraum, 1. OG', 1, true),
    ('Fixed Desk A',       'DESK',           'Fester Schreibtisch mit Rollcontainer', 'Ruhezone, 2. OG', 1, true),
    ('Meetingraum Alster', 'MEETING_ROOM',   'Bildschirm und Whiteboard',             '2. OG',           8, true),
    ('Meetingraum Elbe',   'MEETING_ROOM',   'Videokonferenz-Ausstattung',            '2. OG',           4, true),
    ('Private Office 1',   'PRIVATE_OFFICE', 'Abschließbares Büro',                   '3. OG',           3, true)
  ON CONFLICT (name) DO UPDATE
    SET type = EXCLUDED.type, description = EXCLUDED.description, location = EXCLUDED.location,
        capacity = EXCLUDED.capacity, is_active = true;

  -- 4.4 Equipment: dasselbe Vorgehen
  DELETE FROM public.booking_equipment be
  USING public.equipment e
  WHERE e.id = be.equipment_id AND e.name <> ALL (v_equip_names);
  DELETE FROM public.equipment WHERE name <> ALL (v_equip_names);

  INSERT INTO public.equipment (name, description, total_quantity, is_active) VALUES
    ('Monitor 27"',     'Externer Monitor mit USB-C-Anschluss', 6,  true),
    ('Headset',         'Kabelloses Headset mit Mikrofon',      4,  true),
    ('Webcam',          'Full-HD-Webcam',                       3,  true),
    ('Tastatur & Maus', 'Kabelloses Set',                       6,  true),
    ('Laptop-Ständer',  'Höhenverstellbar',                     8,  true),
    ('Spind',           'Abschließbarer Spind für den Tag',     10, true)
  ON CONFLICT (name) DO UPDATE
    SET description = EXCLUDED.description, total_quantity = EXCLUDED.total_quantity, is_active = true;

  -- 4.5 Sperrzeiten: eine Beispiel-Sperre in zwei Wochen
  DELETE FROM public.availability_blocks WHERE true;
  INSERT INTO public.availability_blocks (space_id, start_date, end_date, reason)
  SELECT id, v_today + 14, v_today + 15, 'Wartung der Videotechnik'
  FROM public.spaces WHERE name = 'Meetingraum Elbe';

  -- 4.6 Beispielbuchungen für den Demo-Kunden (damit „Meine Buchungen“ und der Admin-Bereich nicht leer sind).
  -- Kollidiert eine davon mit einer echten Buchung, wird sie einfach ausgelassen.
  SELECT p.id INTO v_demo_user
  FROM public.profiles p JOIN private.demo_accounts d ON lower(p.email) = lower(d.email)
  WHERE d.role = 'USER'
  LIMIT 1;

  IF v_demo_user IS NOT NULL THEN
    BEGIN
      PERFORM public.create_booking(v_demo_user, (SELECT id FROM public.spaces WHERE name = 'Flex Desk 2'),
        v_today + 3, v_today + 4, 'Beispielbuchung',
        jsonb_build_array(jsonb_build_object('equipment_id', (SELECT id FROM public.equipment WHERE name = 'Monitor 27"'), 'quantity', 1)));
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    BEGIN
      PERFORM public.create_booking(v_demo_user, (SELECT id FROM public.spaces WHERE name = 'Meetingraum Alster'),
        v_today + 7, v_today + 7, 'Team-Workshop',
        jsonb_build_array(jsonb_build_object('equipment_id', (SELECT id FROM public.equipment WHERE name = 'Webcam'), 'quantity', 1)));
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    -- Einzelner Sitzplatz im Privatbüro (zeigt im 3D-Plan einen teilweise belegten Raum).
    BEGIN
      PERFORM public.create_booking(v_demo_user, (SELECT id FROM public.spaces WHERE name = 'Private Office 1'),
        v_today, v_today + 4, 'Sitzplatz-Beispiel', '[]'::jsonb, 2);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    BEGIN
      PERFORM public.create_booking(v_demo_user, (SELECT id FROM public.spaces WHERE name = 'Fixed Desk A'),
        v_today - 10, v_today - 6, NULL, '[]'::jsonb);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;

-- Jede Nacht um 03:00 UTC (04:00 Winterzeit / 05:00 Sommerzeit) zurücksetzen.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'coworking-demo-reset';
SELECT cron.schedule('coworking-demo-reset', '0 3 * * *', 'SELECT private.reset_demo_data()');

-- Gleich jetzt einmal ausführen: setzt Passwörter, Admin-Rolle und Beispieldaten.
SELECT private.reset_demo_data();

-- Kontrolle: beide Konten sollten mit Rolle und bestätigter E-Mail erscheinen.
SELECT p.email, p.role, u.email_confirmed_at IS NOT NULL AS bestaetigt
FROM private.demo_accounts d
LEFT JOIN public.profiles p ON lower(p.email) = lower(d.email)
LEFT JOIN auth.users u ON u.id = p.id;
