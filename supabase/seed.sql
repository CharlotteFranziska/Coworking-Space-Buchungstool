-- Beispieldaten für die lokale Entwicklung (npx supabase db reset lädt diese Datei).
INSERT INTO public.spaces (name, type, description, capacity, price_per_day_cents) VALUES
  ('Flex Desk 1', 'DESK', 'Offener Arbeitsplatz im Großraum, Fensterseite', 1, 2500),
  ('Flex Desk 2', 'DESK', 'Offener Arbeitsplatz im Großraum', 1, 2500),
  ('Fixed Desk A', 'DESK', 'Fester Schreibtisch mit Rollcontainer und Monitor', 1, 3500),
  ('Meetingraum Alster', 'MEETING_ROOM', 'Bis 8 Personen, Bildschirm, Whiteboard', 8, 12000),
  ('Meetingraum Elbe', 'MEETING_ROOM', 'Bis 4 Personen, Videokonferenz-Ausstattung', 4, 8000),
  ('Private Office 1', 'PRIVATE_OFFICE', 'Abschließbares Büro für bis zu 3 Personen', 3, 9000);
