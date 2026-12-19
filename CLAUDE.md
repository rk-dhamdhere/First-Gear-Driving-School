# FirstGear Driving School Management System

Always use the `ponytail` skill when planning and writing code here.

## Stack

- Frontend: React.js + Tailwind CSS
- Backend: Python FastAPI + SQLAlchemy 2.0 + Alembic
- Database: PostgreSQL with `btree_gist` and `pgcrypto`
- Automation: n8n (via MCP)

## Architecture

- All UI and n8n calls go through FastAPI. React and n8n never write to PostgreSQL directly.
- Zero-overlap scheduling is enforced in PostgreSQL with `EXCLUDE USING gist` on `reservations`.
- Events for n8n use a transactional outbox (`outbox_events`): write the event in the same transaction as the business change.
- n8n webhooks are authenticated and carry idempotency keys, so replays never duplicate a message or payment.
- `audit_events`, `payments` and `payment_adjustments` are append-only. Correct a payment with a new `payment_adjustments` row (signed `amount`, linked by `adjusts_payment_id`), never an update or delete.

## Backend API: reservations and payments

When creating or changing a reservation, return `409 Conflict` for both PostgreSQL errors: `23P01` (overlap) and `40P01` (deadlock, which the loser of a simultaneous booking can get instead).

The database does not enforce these, so the API must:

- Book RTO duty with the learner's `assigned_practice_vehicle_id`.
- Reject overlapping bookings for the same learner.
- Respect the instructor's `weekly_off_days`.
- Keep total refunds within the original payment.
- Set the reservation's `is_active = false` in the same transaction as the cancellation.

## Local setup

- Teammates: `docker compose up -d --build` starts everything, including n8n.
- Rishikesh: run `docker compose up -d postgres backend`, then `docker start n8n`, to use the existing `n8n` container instead. Do not start the Compose `n8n` service on that machine: both use port 5678.
- If the project network was recreated (for example after `docker compose down`), reconnect it with `docker network connect firstgear_default n8n`.

## Git

- `main` holds only the core baseline (`v1.0-core`). Never push to it directly.
- Build extras in `feature/*` branches and integrate them in `dev`.
- Before every push, run `alembic heads` (must show one head) and `alembic upgrade head` on a clean database.
- If there are multiple heads, use `alembic merge`. Never rewrite an applied migration.
- Export n8n workflows to `automation/n8n/` with credentials stripped.
