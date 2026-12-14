# Coworking Space – Buchungstool

Webanwendung, mit der Kunden Arbeitsplätze und Räume in einem Coworking Space tage- oder wochenweise online buchen
und dazu Equipment (Monitor, Headset …) auswählen.

| Bereich | Technik |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, React Router (responsive für Desktop und Smartphone) |
| Backend | Supabase: PostgreSQL, Auth, Edge Functions, Row Level Security |
| Datenbankschema | Prisma (Schema + Migrationen) |
| Automatisierung | n8n auf Render (Bestätigungs-, Storno-, Admin- und Erinnerungsmails über die Gmail-API mit OAuth2) |
| Hosting | Vercel (Frontend), Supabase und Render jeweils im kostenlosen Tarif |
| Tests | Vitest + React Testing Library (Unit/Komponenten), Playwright (End-to-End) |

## Schnellstart (Demo-Modus, ohne Supabase)

```bash
npm install
npm run dev
```

Ohne `.env` läuft die App im **Demo-Modus**: Beispiel-Plätze, ein angemeldeter Demo-Admin und Buchungen
nur im Browser-Speicher. So lässt sich das Frontend sofort ausprobieren.

## Projektstruktur

```
├── src/
│   ├── components/      UI-Bausteine (Layout, SpaceCard, BookingForm, EquipmentPicker, PeriodPicker …)
│   ├── context/         ApiProvider (Datenquelle) und AuthProvider (Login-Status)
│   ├── lib/             Buchungsregeln, Formatierung, Supabase-Client, reCAPTCHA
│   ├── pages/           Übersicht, Buchung, Meine Buchungen, Login, admin/ (Admin-Bereich)
│   ├── services/        BookingApi-Schnittstelle mit Supabase- und Mock-Implementierung
│   └── test/            Test-Setup und Hilfsfunktionen
├── e2e/                 Playwright-Tests
├── prisma/
│   ├── schema.prisma    Modelle: Profile, Space, Equipment, Booking, BookingEquipment, AvailabilityBlock
│   └── migrations/0_init  identisch mit supabase/schema.sql (Baseline)
├── supabase/
│   ├── functions/
│   │   ├── _shared/     booking-rules.ts (auch vom Frontend genutzt), Security, HTTP-Helfer
│   │   ├── create-booking/
│   │   └── cancel-booking/
│   ├── config.toml
│   ├── schema.sql        komplettes DB-Schema inkl. RLS und Beispieldaten (für den SQL Editor)
│   └── notifications.sql Mail-Warteschlange: Trigger, pg_net-Versand an n8n, pg_cron-Wiederholung
├── n8n/                 Workflow + Anleitung
└── vercel.json          Weiterleitung aller Pfade auf die React-App
```

## Datenbank

| Tabelle | Inhalt |
| --- | --- |
| `profiles` | E-Mail, Name, Firma, Telefon, Rolle (`USER`/`ADMIN`); wird bei der Registrierung automatisch angelegt |
| `spaces` | Arbeitsplätze und Räume: Name, Typ, Beschreibung, Ort, Kapazität, aktiv |
| `equipment` | Ausleihbares Equipment mit verfügbarer Stückzahl |
| `bookings` | Nutzer, Platz, Start- und Enddatum (inklusive), Status, Notiz |
| `booking_equipment` | Equipment und Menge pro Buchung |
| `availability_blocks` | Sperrzeiten pro Platz |

## Mit Supabase verbinden

1. Projekt auf [supabase.com](https://supabase.com) anlegen.
2. **Datenbank anlegen:** In Supabase *SQL Editor → New query*, den Inhalt von `supabase/schema.sql` einfügen und *Run*.
   Das Skript ist idempotent (mehrfach ausführbar) und legt auch Beispieldaten an (Abschnitt 5, optional).
3. `.env.example` nach `.env` kopieren und `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` eintragen
   (*Project Settings → API*).
4. Registrieren und sich selbst zum Admin machen (im SQL Editor):
   ```sql
   update public.profiles set role = 'ADMIN' where email = 'deine@adresse.de';
   ```
5. Edge Functions deployen (kein Docker nötig):
   ```bash
   npx supabase login
   npx supabase link --project-ref <projekt-ref>
   npm run functions:deploy
   ```
   Die Supabase-Schlüssel (`SUPABASE_URL`, Secret- und Publishable-Key) stellt Supabase den Functions automatisch bereit.
   Optional: `npx supabase secrets set ALLOWED_ORIGIN=https://<deine-app>.vercel.app RECAPTCHA_SECRET_KEY=...`

## Mails mit n8n einrichten

Voraussetzung: `supabase/schema.sql` ist ausgeführt. Alles läuft in kostenlosen Tarifen.

> Render Free blockiert ausgehende SMTP-Ports. Deshalb verschickt n8n die Mails über die **Gmail-API (OAuth2)**, nicht per SMTP.

![n8n-Workflow „booking-events“: Webhook von Supabase, Verzweigung nach Ereignis, Gmail-Versand](docs/screenshots/n8n-workflow.png)

*Der n8n-Workflow: Supabase meldet neue Buchungen, Stornierungen und Erinnerungen per Webhook, n8n verschickt daraufhin die passenden Mails über Gmail.*

1. **Google-Cloud-Projekt:** In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt anlegen,
   die **Gmail API** aktivieren, den OAuth-Zustimmungsbildschirm (Typ „Extern“) einrichten und eine
   OAuth-Client-ID vom Typ „Webanwendung“ erstellen. Als autorisierte Weiterleitungs-URI die *OAuth Redirect URL*
   aus dem n8n-Credential eintragen (`https://coworkingspace-project-n8n.onrender.com/rest/oauth2-credential/callback`).
   Den Zustimmungsbildschirm danach **veröffentlichen** („In Produktion“), sonst läuft die Anmeldung alle 7 Tage ab.
2. **n8n öffnen:** <https://coworkingspace-project-n8n.onrender.com> (der erste Aufruf kann bis zu 1 Minute dauern).
3. **Zugangsdaten anlegen** (*Credentials → Create*):
   - *Gmail OAuth2 API*: Client-ID und Client-Secret aus Schritt 1 eintragen, *Sign in with Google* und mit dem Absender-Gmail-Konto anmelden.
   - *Header Auth*: Name „Supabase Webhook Secret“, Name des Headers `X-Webhook-Secret`, Wert = ein langes zufälliges Geheimnis.
4. **Workflow importieren:** *Workflows → Import from File* → `n8n/workflows/booking-events.json`.
   Im Knoten „Webhook (Supabase)“ die Header-Auth-Zugangsdaten wählen, in den vier Gmail-Knoten das Gmail-OAuth2-Credential.
   Speichern und **veröffentlichen/aktivieren**.
5. **Supabase verbinden:** `supabase/notifications.sql` öffnen, in Abschnitt 2 dasselbe Geheimnis und deine Admin-Adresse
   eintragen, dann im SQL Editor ausführen. (Absender ist automatisch das Gmail-Konto aus dem Credential.)
6. **Testen:** In der App eine Buchung anlegen. Nach 1–2 Minuten kommen Bestätigung und Admin-Mail.
   Status prüfen: `SELECT id, event, status, attempts, last_error FROM private.notification_events ORDER BY id DESC;`

Details und Fehlersuche: [`n8n/README.md`](n8n/README.md).

## GitHub Actions

| Workflow | Wann | Was |
| --- | --- | --- |
| `ci.yml` | bei jedem Push und Pull Request | Lint, Typecheck, Prisma-Validierung, Vitest, Build |
| `keep-alive.yml` | alle 3 Tage + manuell | fragt Supabase an (Free-Projekte pausieren nach 7 Tagen ohne Aktivität) und weckt n8n auf Render |

Secrets für den Keep-alive unter *Settings → Secrets and variables → Actions → New repository secret*:
`SUPABASE_URL` (z. B. `https://<projekt-ref>.supabase.co`) und `SUPABASE_ANON_KEY` (anon bzw. publishable key).
Hinweis: GitHub pausiert zeitgesteuerte Workflows, wenn 60 Tage lang nichts im Repository passiert.

## Frontend auf Vercel

Repository bei Vercel importieren (Framework: Vite), Umgebungsvariablen `VITE_SUPABASE_URL` und
`VITE_SUPABASE_ANON_KEY` setzen, deployen. `vercel.json` sorgt dafür, dass Links wie `/meine-buchungen` direkt funktionieren.
In Supabase unter *Authentication → URL Configuration* die Vercel-URL als Site URL eintragen.

### Prisma

`prisma/schema.prisma` bildet dieselben Tabellen ab (geprüft: `prisma migrate diff` gegen eine mit `schema.sql`
angelegte Datenbank ist leer). Wer später Migrationen mit Prisma verwalten will, trägt `DATABASE_URL` in `.env` ein
und markiert das bereits ausgeführte Skript einmalig als angewendet:

```bash
npx prisma migrate resolve --applied 0_init
```

Neue Änderungen danach mit `npm run db:migrate:dev` erzeugen. RLS-Policies, Trigger und Funktionen pflegt Prisma
nicht selbst; solche Änderungen als SQL in die jeweilige Migration schreiben.

## Wie Doppelbuchungen verhindert werden

1. **Frontend:** zeigt die Verfügbarkeit (`get_occupied_ranges`) und prüft Eingaben vorab – nur für schnelles Feedback.
2. **Edge Function `create-booking`:** prüft Login, Eingaben (`booking-rules.ts`), reCAPTCHA und Rate Limit.
3. **Datenbank (verbindlich):** Exclusion Constraint `bookings_no_overlap` auf `(space_id, daterange)` für alle nicht
   stornierten Buchungen, plus Trigger gegen Buchungen in Sperrzeiten. Das greift auch bei gleichzeitigen Anfragen.
4. **Equipment:** Ein Trigger prüft pro Tag des Zeitraums, dass nie mehr Stück vergeben sind als vorhanden.
   Buchung und Equipment werden über die SQL-Funktion `create_booking` in einer Transaktion gespeichert.

## Sicherheit

- **RLS:** Kunden sehen nur eigene Buchungen; Plätze, Equipment und Sperrzeiten pflegt nur die Rolle `ADMIN`.
  Buchungen können Clients nicht direkt schreiben, nur über die Edge Functions.
- **Serverseitige Validierung:** gemeinsame Regeln in `supabase/functions/_shared/booking-rules.ts`.
- **reCAPTCHA v3:** aktiv, sobald `VITE_RECAPTCHA_SITE_KEY` (Frontend) und `RECAPTCHA_SECRET_KEY` (Secret) gesetzt sind.
- **Rate Limiting:** max. 5 Buchungen pro Nutzer in 10 Minuten (`_shared/security.ts`).
- Rollen-Eskalation ausgeschlossen: Nutzer dürfen im Profil nur Name, Firma und Telefon ändern.

## Tests & Qualität

```bash
npm test              # Vitest: Buchungsregeln, Mock-API, Formular, Seiten
npm run test:e2e      # Playwright (einmalig: npx playwright install), Desktop + Smartphone
npm run typecheck
npm run lint
npm run build
```

## Nächste Schritte

- [ ] Supabase-Projekt anlegen und verbinden
- [ ] Admin: Buchungen ändern/verschieben, Filter und Export
- [ ] Kalenderansicht der Belegung pro Platz
- [ ] Edge Functions mit Deno-Tests absichern (`deno test`)
