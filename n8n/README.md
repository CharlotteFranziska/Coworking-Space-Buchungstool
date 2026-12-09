# n8n-Automatisierung (Render + Gmail-API)

n8n läuft kostenlos auf Render: <https://coworkingspace-project-n8n.onrender.com>

## So funktioniert es

```
Buchung/Storno ──► Supabase-Trigger ──► private.notification_events (Warteschlange)
                                               │  pg_cron, jede Minute
                                               ▼
                                   pg_net POST an n8n-Webhook ──► n8n ──► Gmail-API (OAuth2) ──► Mails
```

- Die Buchung hängt **nie** von n8n ab. Ereignisse werden nur vorgemerkt.
- Schläft n8n (Render Free nach 15 Min. ohne Aufruf), weckt der erste Versuch den Dienst.
  Der nächste Versuch eine Minute später kommt durch. Bis zu 10 Versuche, danach Status `failed`.
- Erinnerungen: täglich 17 Uhr (Winterzeit) für alle Buchungen, die am nächsten Tag beginnen.
  Auch die kommen aus Supabase, weil n8n-Zeitpläne nicht laufen, solange Render schläft.

## Workflow

`workflows/booking-events.json` – ein Webhook, vier Mails:

| Ereignis | Mail |
| --- | --- |
| `booking.created` | Bestätigung an Kunden + Info an Admin |
| `booking.cancelled` | Stornierung an Kunden |
| `booking.reminder` | Erinnerung an Kunden |

Die Admin-Adresse kommt aus Supabase (`private.app_settings`), Absender ist das Gmail-Konto des Credentials.
Im Workflow muss nichts angepasst werden, nur die Credentials auswählen.

**Warum Gmail-API statt SMTP?** Render Free blockiert ausgehende SMTP-Ports (25/465/587), SMTP-Versuche enden im Timeout.
Die Gmail-API läuft über HTTPS und funktioniert deshalb.

## Einrichtung

Siehe Schritt-für-Schritt-Anleitung in der Haupt-README, Abschnitt „Mails mit n8n einrichten“.

## Fehlersuche

```sql
-- Letzte Benachrichtigungen und ihr Status (im Supabase SQL Editor)
SELECT id, event, status, attempts, last_error, created_at, sent_at
FROM private.notification_events ORDER BY id DESC LIMIT 20;

-- Fehlgeschlagene noch einmal senden
UPDATE private.notification_events SET status = 'pending', attempts = 0 WHERE status = 'failed';
```

- `HTTP 403`: Das Secret in n8n (Header Auth) stimmt nicht mit `n8n_webhook_secret` in Supabase überein.
- `HTTP 404`: Workflow in n8n nicht veröffentlicht/aktiv, oder falsche Webhook-URL.
- Mails kommen nicht an: In n8n unter *Executions* nachsehen.
- `invalid_grant` / „Token has been expired or revoked“: Der Google-Zustimmungsbildschirm steht noch auf „Testen“
  (Anmeldung läuft nach 7 Tagen ab). Auf „In Produktion“ stellen und im Credential neu anmelden.
