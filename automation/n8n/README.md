# n8n workflows

FastAPI decides who gets which message and when to stop. n8n provides the clock and the WhatsApp delivery. Credentials are not in these files.

| File | Runs | Does |
| :--- | :--- | :--- |
| `message-delivery.json` | Every minute, and on the `firstgear-events` webhook | Sends every message, including breakdown alerts |
| `enquiry-follow-ups.json` | Hourly, 10:00 to 19:00 | Queues Day 1, Week 1 and Week 2 follow-ups; closes enquiries with no answer |
| `licence-alerts.json` | 09:00, 12:00 and 15:00 | Queues learner's licence eligibility and expiry alerts |
| `lesson-updates.json` | Reminders hourly, 16:00 to 20:00; summaries every 10 minutes, 07:00 to 21:50 | Queues day-before reminders and post-lesson notes |
| `waitlist-offers.json` | Every 5 minutes, 06:00 to 21:55 | Offers the slot of a cancelled lesson to the learner who has waited longest; asks the next one after 30 minutes |
| `vehicle-reminders.json` | 09:00 and 12:00 | Queues insurance, PUC and service reminders for the office: 30 days before, 7 days before, and on the day |
| `whatsapp-opt-out.json` | On each WhatsApp message | Stops follow-ups for a number that replies STOP |

## Set up

1. Import each file in n8n.
2. Create two **Header Auth** credentials, with the values from the root `.env`:

   | Use it in | Header name | Value |
   | :--- | :--- | :--- |
   | Every node that calls `http://backend:8000` | `X-Service-Key` | `N8N_SERVICE_API_KEY` |
   | **Outbox event** (webhook) | `X-Webhook-Secret` | `N8N_WEBHOOK_SECRET` |

3. Create a **WhatsApp API** credential, select it in **Send on WhatsApp**, and replace `YOUR_PHONE_NUMBER_ID` in its URL.
4. In Meta, create one template in language `en` for each entry in `backend/app/services/messages.py`, with the same name, text and named parameters. `login_code` is the exception: create it in the **Authentication** category with a copy-code button.
5. Publish the workflows. Publish `message-delivery` last: nothing is sent until it runs.

`whatsapp-opt-out` needs a **WhatsApp Trigger** credential and a public n8n URL.

`message-delivery` saves no executions, because they would contain login codes. Failures are listed by FastAPI (see below).

## Delivery contract

1. A business change writes a row to `outbox_events` and `notifications` in the same transaction.
2. FastAPI posts `{event_id, event_type, idempotency_key}` to the webhook, with no personal data.
3. n8n calls `POST /api/v1/automation/outbox/{event_id}/claim`. Only the first call gets `"send": true` and the message. This is also where converted or opted-out learners and cancelled lessons are stopped.
4. n8n reports `SENT`, `FAILED` or `UNKNOWN` to `POST /api/v1/automation/outbox/{event_id}/result`.

| Case | What happens |
| :--- | :--- |
| Webhook replayed | The claim returns `"send": false`, so nothing is sent |
| Webhook or WhatsApp rejects it | Retried after 2, 4, 8 and 16 minutes; `FAILED` after 5 attempts |
| Timeout, or no report within 10 minutes | `FAILED` at once, because the message may have gone out |

Officers and owners see failures at `GET /api/v1/outbox/failed` and retry one with `POST /api/v1/outbox/{event_id}/retry`. Check for a duplicate first if the error says the message may have been sent.

When exporting a changed workflow, remove every `credentials` block and the phone number ID.
