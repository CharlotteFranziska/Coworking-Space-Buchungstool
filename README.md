# Coworking Space – Buchungstool

Anwendung, mit der Kunden Arbeitsplätze und Räume in einem Coworking Space tage- oder wochenweise online buchen
und dazu Equipment (Monitor, Headset …) auswählen.

| Bereich | Technik |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, React Router (responsive für Desktop und Smartphone) |
| 3D-Raumplan | React Three Fiber + drei (three.js), wird erst beim Öffnen der 3D-Ansicht nachgeladen |
| Backend | Supabase: PostgreSQL, Auth, Edge Functions, Row Level Security |
| Datenbankschema | Prisma (Schema + Migrationen) |
| Automatisierung | n8n auf Render (Bestätigungs-, Storno-, Admin- und Erinnerungsmails über die Gmail-API mit OAuth2) |
| Hosting | Vercel (Frontend), Supabase und Render jeweils im kostenlosen Tarif |
| Tests | Vitest + React Testing Library (Unit/Komponenten), Playwright (End-to-End) |

## Live-Demo

**➡️ [coworking-space-buchungstool.vercel.app](https://coworking-space-buchungstool.vercel.app/)**

Zum Ausprobieren ohne Registrierung gibt es zwei Demo-Zugänge. Auf der Login-Seite reicht ein Klick auf
*Als Kunde anmelden* bzw. *Als Admin anmelden*.

| Rolle | E-Mail | Passwort | Was man sieht |
| --- | --- | --- | --- |
| Kunde | `demo@example.com` | `Demo-Coworking-2026` | Plätze buchen (mit Equipment), eigene Buchungen ansehen und stornieren |
| Admin | `demo-admin@example.com` | `Demo-Admin-2026` | zusätzlich alle Buchungen, Plätze, Equipment und Sperrzeiten verwalten |

- Alle Demo-Daten werden **jede Nacht automatisch zurückgesetzt** (pg_cron), Änderungen im Admin-Bereich sind also ausdrücklich erlaubt.
- An die Demo-Adressen werden keine Mails verschickt. Wer die Bestätigungsmails über n8n sehen möchte,
  registriert sich mit der eigenen Adresse.
- Datenbank, Edge Functions und Doppelbuchungsschutz sind echt: Eine bereits belegte Zeit lässt sich nicht noch einmal buchen.

![n8n-Workflow „booking-events“: Webhook von Supabase, Verzweigung nach Ereignis, Gmail-Versand](docs/screenshots/n8n-workflow.png)

*Der n8n-Workflow: Supabase meldet neue Buchungen, Stornierungen und Erinnerungen per Webhook, n8n verschickt daraufhin die passenden Mails über Gmail.*

## 3D-Raumplan

Die Platzübersicht startet mit dem 3D-Plan. Er zeigt alle Etagen des Coworking Space,
freie Plätze grün und belegte rot, jeweils für den gewählten Zeitraum. Ein Klick auf einen Tisch oder Raum öffnet die
Platzkarte mit dem Buchen-Button. Räume mit mehreren Plätzen (Meetingräume, Privatbüros) lassen sich ganz oder
platzweise buchen: Ein Klick auf einen Stuhl wählt genau diesen Sitzplatz, teilweise belegte Räume erscheinen orange.
Die Liste gibt es weiterhin über den Umschalter *Liste*. Die Anordnung wird aus den vorhandenen Daten berechnet (Etage aus dem Feld *Ort*),
neue Plätze aus dem Admin-Bereich erscheinen also automatisch im Plan. three.js wird erst geladen, wenn jemand die
3D-Ansicht öffnet, die Listenansicht bleibt dadurch schnell.

![3D-Raumplan: drei Etagen mit Arbeitsplätzen, Meetingräumen und Privatbüro, farbig nach Verfügbarkeit](docs/screenshots/3d-raumplan.png)

## Projektstruktur

```
├── src/
│   ├── App.tsx          Routen, Kopfzeile/Navigation und Login-Schutz
│   ├── context.tsx      ApiProvider (Datenquelle), AuthProvider (Login-Status), Lade-Hooks
│   ├── types.ts         Datentypen und deutsche Bezeichnungen
│   ├── components/      BookingForm (mit Kalender, Sitzplan, Ticket), SpaceCard …, floorplan/ = 3D-Raumplan
│   ├── lib/             Buchungsregeln, Datum/Kalender, Formatierung, Layout des 3D-Plans, reCAPTCHA
│   ├── pages/           Übersicht, Buchung, Meine Buchungen, Login, Admin-Bereich
│   ├── services/        BookingApi-Schnittstelle mit Supabase- und Mock-Implementierung, Demo-Zugänge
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
│   ├── demo.sql          öffentliche Demo-Konten, Schutz der Konten, nächtlicher Reset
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
| `bookings` | Nutzer, Platz, optional Sitzplatz im Raum, Start- und Enddatum (inklusive), Status, Notiz |
| `booking_equipment` | Equipment und Menge pro Buchung |
| `availability_blocks` | Sperrzeiten pro Platz |

## Wie Doppelbuchungen verhindert werden

1. **Frontend:** zeigt die Verfügbarkeit (`get_occupied_ranges`) und prüft Eingaben vorab – nur für schnelles Feedback.
2. **Edge Function `create-booking`:** prüft Login, Eingaben (`booking-rules.ts`), reCAPTCHA und Rate Limit.
3. **Datenbank (verbindlich):** Exclusion Constraint `bookings_no_overlap` auf `(space_id, daterange, Sitzplatzbereich)`
   für alle nicht stornierten Buchungen, plus Trigger gegen Buchungen in Sperrzeiten. Ein einzelner Sitzplatz zählt als
   Bereich `[n,n]`, der ganze Raum als `[1,∞)`. Damit kollidieren zwei Buchungen desselben Platzes und jede Sitzplatzbuchung
   mit einer Raumbuchung, verschiedene Sitzplätze im selben Raum aber nicht. Das greift auch bei gleichzeitigen Anfragen.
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
