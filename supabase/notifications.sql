-- =============================================================================
-- Coworking Space – Benachrichtigungen an n8n (Bestätigung, Storno, Admin, Erinnerung)
-- Voraussetzung: supabase/schema.sql wurde ausgeführt.
-- In Supabase: SQL Editor → New query → Inhalt einfügen → Werte in Abschnitt 2 anpassen → Run.
-- Idempotent: kann mehrfach ausgeführt werden (z. B. um Einstellungen zu ändern).
--
-- Ablauf: Jede neue/stornierte Buchung landet als Ereignis in private.notification_events
-- (Outbox). Die Buchung selbst hängt NICHT von n8n ab. Ein pg_cron-Job schickt offene
-- Ereignisse jede Minute per pg_net an den n8n-Webhook und wiederholt fehlgeschlagene
-- Versuche. So gehen keine Mails verloren, wenn n8n auf Render gerade schläft: Der erste
-- Aufruf weckt den Dienst, der nächste Versuch kommt durch.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Eigenes Schema, das Supabase NICHT über die API freigibt.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Tabellen
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.app_settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS private.notification_events (
  id            BIGSERIAL PRIMARY KEY,
  event         TEXT NOT NULL,
  payload       JSONB NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts      INTEGER NOT NULL DEFAULT 0,
  request_id    BIGINT,
  last_attempt  TIMESTAMPTZ,
  last_error    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notification_events_pending_idx
  ON private.notification_events (id) WHERE status = 'pending';

-- -----------------------------------------------------------------------------
-- 2. Einstellungen – HIER ANPASSEN
-- -----------------------------------------------------------------------------
INSERT INTO private.app_settings (key, value) VALUES
  ('n8n_webhook_url',    'https://coworkingspace-project-n8n.onrender.com/webhook/coworking-booking-events'),
  ('n8n_webhook_secret', 'BITTE-AENDERN-langes-zufaelliges-geheimnis'),
  ('admin_email',        'admin@example.com'),
  ('sender_email',       'deine.adresse@gmail.com'),  -- nur Info, Absender ist das Gmail-Konto in n8n
  ('max_attempts',       '10')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

CREATE OR REPLACE FUNCTION private.setting(p_key text)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT value FROM private.app_settings WHERE key = p_key;
$$;

-- -----------------------------------------------------------------------------
-- 3. Ereignisse erzeugen
-- -----------------------------------------------------------------------------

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

-- Trigger auf bookings. Läuft erst beim COMMIT (DEFERRABLE INITIALLY DEFERRED),
-- damit das in derselben Transaktion gebuchte Equipment schon gespeichert ist.
-- Fehler hier dürfen eine Buchung niemals verhindern.
CREATE OR REPLACE FUNCTION private.enqueue_booking_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event text;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status <> 'CANCELLED' THEN
    v_event := 'booking.created';
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'CANCELLED' AND OLD.status IS DISTINCT FROM 'CANCELLED' THEN
    v_event := 'booking.cancelled';
  ELSE
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO private.notification_events (event, payload)
    VALUES (v_event, private.booking_payload(NEW.id, v_event));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Benachrichtigung konnte nicht vorgemerkt werden: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS bookings_enqueue_notification ON public.bookings;
CREATE CONSTRAINT TRIGGER bookings_enqueue_notification
  AFTER INSERT OR UPDATE OF status ON public.bookings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.enqueue_booking_event();

-- Erinnerungen für alle bestätigten Buchungen, die morgen beginnen (einmal pro Buchung).
CREATE OR REPLACE FUNCTION private.enqueue_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO private.notification_events (event, payload)
  SELECT 'booking.reminder', private.booking_payload(b.id, 'booking.reminder')
  FROM public.bookings b
  WHERE b.status = 'CONFIRMED'
    AND b.start_date = (now() AT TIME ZONE 'Europe/Berlin')::date + 1
    AND NOT EXISTS (
      SELECT 1 FROM private.notification_events n
      WHERE n.event = 'booking.reminder' AND n.payload -> 'booking' ->> 'id' = b.id::text
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Versand mit Wiederholung
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.dispatch_notifications()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_row      private.notification_events%ROWTYPE;
  v_resp     record;
  v_url      text := private.setting('n8n_webhook_url');
  v_secret   text := private.setting('n8n_webhook_secret');
  v_max      integer := COALESCE(private.setting('max_attempts')::integer, 10);
  v_sent     integer := 0;
BEGIN
  IF v_url IS NULL OR v_url = '' THEN RETURN 0; END IF;

  FOR v_row IN
    SELECT * FROM private.notification_events
    WHERE status = 'pending'
    ORDER BY id
    LIMIT 50
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Ergebnis des letzten Versuchs auswerten
    IF v_row.request_id IS NOT NULL THEN
      SELECT status_code, timed_out, error_msg INTO v_resp
      FROM net._http_response WHERE id = v_row.request_id;

      IF NOT FOUND THEN
        -- Antwort steht noch aus (n8n wacht evtl. gerade auf) – max. 2 Minuten warten
        CONTINUE WHEN v_row.last_attempt > now() - interval '2 minutes';
      ELSIF v_resp.status_code BETWEEN 200 AND 299 THEN
        UPDATE private.notification_events
        SET status = 'sent', sent_at = now(), last_error = NULL
        WHERE id = v_row.id;
        v_sent := v_sent + 1;
        CONTINUE;
      ELSE
        UPDATE private.notification_events
        SET last_error = COALESCE(v_resp.error_msg, 'HTTP ' || v_resp.status_code::text)
        WHERE id = v_row.id;
      END IF;
    END IF;

    IF v_row.attempts >= v_max THEN
      UPDATE private.notification_events SET status = 'failed' WHERE id = v_row.id;
      CONTINUE;
    END IF;

    UPDATE private.notification_events
    SET request_id = net.http_post(
          url := v_url,
          body := v_row.payload || jsonb_build_object('event_id', v_row.id),
          headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', v_secret),
          timeout_milliseconds := 60000
        ),
        attempts = attempts + 1,
        last_attempt = now()
    WHERE id = v_row.id;
  END LOOP;

  RETURN v_sent;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Zeitpläne (pg_cron, Zeiten in UTC)
-- -----------------------------------------------------------------------------
SELECT cron.unschedule(jobid) FROM cron.job
WHERE jobname IN ('coworking-dispatch-notifications', 'coworking-enqueue-reminders');

-- Jede Minute offene Benachrichtigungen senden bzw. erneut versuchen.
SELECT cron.schedule('coworking-dispatch-notifications', '* * * * *', 'SELECT private.dispatch_notifications()');

-- Täglich 16:00 UTC (17:00 Winterzeit / 18:00 Sommerzeit) Erinnerungen für morgen vormerken.
SELECT cron.schedule('coworking-enqueue-reminders', '0 16 * * *', 'SELECT private.enqueue_reminders()');

-- -----------------------------------------------------------------------------
-- Nützliche Abfragen
-- -----------------------------------------------------------------------------
-- Status der Benachrichtigungen:
--   SELECT id, event, status, attempts, last_error, created_at, sent_at
--   FROM private.notification_events ORDER BY id DESC LIMIT 20;
-- Fehlgeschlagene erneut versuchen:
--   UPDATE private.notification_events SET status = 'pending', attempts = 0 WHERE status = 'failed';
-- Erinnerungen sofort testen (für Buchungen, die morgen beginnen):
--   SELECT private.enqueue_reminders();
