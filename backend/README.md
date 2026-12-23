# FirstGear API

Backend API for the FirstGear driving school management system. It provides phone + OTP login with role-based access, learner onboarding, lesson and simulator bookings, RTO operations, billing, enquiry automation, package and enrollment workflows, quota reporting, private learner document storage, and Phase 4 differentiators.

## Technology stack

- Python 3.11+
- FastAPI and Uvicorn
- PostgreSQL with Psycopg 3
- SQLAlchemy 2.0 and Alembic
- Pydantic v2 and Pydantic Settings
- Pytest and HTTPX
- Boto3 for S3-compatible private document storage
- `python-multipart` for document uploads

## Folder structure

```text
backend/
├── app/
│   ├── api/                 # Versioned API routers and endpoints
│   ├── core/                # Settings, logging, and exceptions
│   ├── db/                  # Declarative base, session factory, and seed script
│   ├── dependencies/
│   ├── models/              # SQLAlchemy models; import new ones in __init__.py
│   ├── schemas/
│   ├── services/
│   └── main.py
├── docs/                    # API contract, database dependencies, and implementation status
├── alembic/                 # Migrations
├── tests/
├── .env.example
├── alembic.ini
└── requirements.txt
```

## Prerequisites

- Python 3.11 or newer
- PostgreSQL installed locally or a reachable PostgreSQL instance
- VS Code with the Python extension (recommended)

## Setup (Windows PowerShell)

From the repository root:

```powershell
cd .\backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

If PowerShell prevents virtual environment activation, either allow it for the current process with `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` or invoke `.venv\Scripts\python.exe` directly.

## Environment configuration

Edit `backend\.env` (never commit it). The example file contains development placeholders:

```dotenv
APP_NAME=FirstGear API
APP_VERSION=1.0.0
ENVIRONMENT=development
DEBUG=true
DATABASE_URL=postgresql+psycopg://firstgear:change-me@localhost:5433/firstgear
CORS_ORIGINS=["http://localhost:3000","http://localhost:5173"]
LOG_LEVEL=INFO
JWT_SECRET=change-me
N8N_WEBHOOK_SECRET=change-me
N8N_SERVICE_API_KEY=change-me
N8N_WEBHOOK_URL=http://localhost:5678/webhook/firstgear-events
S3_ENDPOINT_URL=http://localhost:9000
S3_ACCESS_KEY=firstgear
S3_SECRET_KEY=change-me
```

The three secrets are required and need at least 32 characters. Copy them from the root `.env`.

From the host, the Compose database is at `localhost:5433`; use the `POSTGRES_PASSWORD` from the root `.env`. Inside the Compose network it is `postgres:5432`, which the root `.env` already sets for the container. Do not put production credentials in source control. `DATABASE_URL` must use the `postgresql+psycopg` SQLAlchemy driver.

## Run the API

With the virtual environment active and the current directory set to `backend`:

```powershell
uvicorn app.main:app --reload
```

The server listens at `http://127.0.0.1:8000` by default.

## API documentation and health checks

- Swagger UI: <http://127.0.0.1:8000/docs>
- ReDoc: <http://127.0.0.1:8000/redoc>
- OpenAPI JSON: <http://127.0.0.1:8000/openapi.json>
- API health (does not require PostgreSQL): <http://127.0.0.1:8000/api/v1/health>
- PostgreSQL health: <http://127.0.0.1:8000/api/v1/health/db>

The database health endpoint runs `SELECT 1` and returns HTTP 503 with a safe message if PostgreSQL is unavailable.

## Automation

`app/services/automation.py` decides which messages are due, and `app/services/outbox.py` delivers them through n8n. The delivery contract and workflow setup are in [`automation/n8n/README.md`](../automation/n8n/README.md).

| Endpoints | Who | Authentication |
| :--- | :--- | :--- |
| `/api/v1/automation/*` | n8n | `X-Service-Key` header |
| `/api/v1/enquiries`, `/api/v1/outbox/*`, `/api/v1/breakdowns/{id}/confirm` | Officers and owners | `Authorization: Bearer` token |
| `/api/v1/breakdowns` | Officers, owners and instructors | `Authorization: Bearer` token |

The login endpoint must issue HS256 tokens signed with `JWT_SECRET`, with `sub` (the user ID) and `exp`.

Create enquiries with `create_enquiry()`, not by adding a `Learner` directly, or they get no follow-ups. Converting a learner needs no extra step: changing `status` stops them.

## Waitlist

| Endpoints | Who |
| :--- | :--- |
| `POST`, `GET /learners/{id}/waitlist`, `DELETE /learners/{id}/waitlist/{entry_id}` | Officers, owners, the learner and their parents |
| `POST /learners/{id}/waitlist/offers/{offer_id}/accept` | The same |
| `POST /automation/jobs/waitlist-offers` | n8n |

A learner waits for a time of day, such as 07:00 to 08:00. When a lesson is cancelled, the job offers its slot to the learner who has waited longest and can take it. The offer lasts 30 minutes, then the next learner is asked. It does not hold the slot: the first confirmed booking wins, and accepting too late gives `409`. Only cancelled lessons free a slot, not moved ones.

## Owner KPIs

Owners only. Dates are whole days in school time, both included. Without dates, the range is this month until today.

| Endpoint | Returns |
| :--- | :--- |
| `GET /owner/kpis?start_date=&end_date=` | The same report for the `selected` dates, `today`, `this_week` (from Monday) and `this_month` |
| `GET /owner/kpis/export?format=csv&start_date=&end_date=` | A file with the selected dates, as `csv` or `pdf`. Each export adds a `kpis.exported` audit event |

| KPI | How it is worked out |
| :--- | :--- |
| Collected, refunded | Payments and adjustments made in the period, with GST and government fees |
| School fees, GST, government fees | From the invoices issued in the period, because a payment is not split between them |
| Outstanding | Unpaid invoices of all learners at the end of the period, however old. One learner's advance does not reduce another's dues |
| Cost per km | Fuel and maintenance costs ÷ distance between the first and last odometer reading in the period |
| First-try pass rate | Learners who passed their first RTO test ÷ learners whose first test was in the period, by test date |
| Enquiry conversion | Learners who have enrolled since ÷ enquiries received in the period |

A rate or cost without a denominator is `null`, and "N/A" in the files.
## Phase 4: packages, enrollments, quotas, and documents

The package and enrollment endpoints use existing database tables. Package configuration is owner-only; package reads are available to owners, officers, learners, and instructors. Enrollment creation uses an existing learner profile, snapshots the fields currently supported by the schema, and writes the enrollment, audit event, learner conversion, follow-up stop, and outbox event in one database transaction.

Documents are stored outside PostgreSQL. The development adapter is opt-in via `DOCUMENT_STORAGE_BACKEND=local` and only runs when `ENVIRONMENT=development`. Production must explicitly configure a private S3-compatible bucket. Uploads accept PDF, JPEG, and PNG files up to 10 MiB. Document access is limited to owners, officers, and the learner who owns the profile; parents and instructors are denied.

Some Phase 4 requirements are blocked by database-owned schema gaps: the full entitlement snapshot, verified licence document types and expiry metadata, and rejection reason columns. Staff check the driving licence before a refresher enrollment. See the [API contract](docs/API_CONTRACT.md), [database requirements](docs/DATABASE_REQUIREMENTS.md), [backend workflow](docs/BACKEND_WORKFLOW.md), and [implementation status](docs/IMPLEMENTATION_STATUS.md).

Default packages are seeded only by the explicit seed command; application startup does not create production package rows. Coordinate seed execution and database changes with the database owner.

## Differentiators (Phase 4)

All paths start with `/api/v1`. Field details are in the Swagger UI.

| Feature | Endpoints | Who |
| :--- | :--- | :--- |
| Proof of lesson | `POST /lessons/{id}/proofs/{START or END}/code` | The learner |
| | `.../verify` | The instructor of that lesson |
| | `.../exception` | Officers and owners; audited with a reason |
| Test readiness | `POST`, `GET /enrollments/{id}/readiness`, `GET /readiness/at-risk`, `GET /readiness/weights` | Officers and owners |
| | `PUT /readiness/weights` | Owners |
| Driving passport | `POST /enrollments/{id}/sign-off` | An instructor who taught the course |
| | `POST /enrollments/{id}/passports` | The learner, with `"consent": true` |
| | `POST /passports/{id}/revoke` | The learner, officers and owners |
| | `GET /passports/{token}` | Anyone with the link |
| Live map | WebSocket `/telemetry/live` | Owners |
| Impact alerts | `POST /impact-alerts/simulate` | Officers and owners |
| | `GET /impact-alerts` | Officers, owners, and instructors for their own |
| | `POST /impact-alerts/{id}/review` | The instructor in the vehicle |
| Fleet health | `GET /fleet/health?days=90` | Officers and owners |
| Vehicle records | `GET /fleet/vehicles`, `POST /fleet/vehicles/{id}/odometer`, `POST /fleet/fuel-records` | Officers, owners and instructors |
| | Other changes under `/fleet/vehicles`, `/fleet/maintenance`, reading fuel records | Officers and owners |
| Replacement car | `POST /breakdowns/{id}/replace-vehicle`, then `/confirm` to tell the learner | Officers and owners |
| In-app notifications | `GET /notifications`, `POST /notifications/{id}/read`, `/acknowledge` | The person or role they are for |
| Payment links | `POST /enrollments/{id}/payment-links` | Officers and owners |
| | `POST /webhooks/payments/{RAZORPAY or CASHFREE}` | The gateway, by signature |

- **Proof of lesson:** codes last 5 minutes, allow 5 tries and work once. They change the lesson's status, so use them instead of setting it directly. Optional odometer readings feed the passport's km and the cost per km.
- **Readiness:** skill ratings in `lesson_scorecards.skill_ratings` must be numbers from 1 to 5; anything else is skipped. If an input has no data, `score` is null and `missing_inputs` lists it.
- **Live map:** the first message must be `{"token": "<access token>"}`. Start the made-up GPS with `python -m app.simulate_gps`. It only tracks vehicles whose booking is running now.
- **Not available:** `cost_per_km`, `km_logged` and `health_score` are null when the records behind them are missing. Show "N/A".
- **Payment links:** sandbox only. The API does not call the gateway: create a UPI-only link in its test dashboard, with the returned `id` as `reference_id` (Razorpay) or `link_id` (Cashfree). A webhook stays off until `RAZORPAY_TEST_WEBHOOK_SECRET` or `CASHFREE_TEST_CLIENT_SECRET` is set, and always in production.

## Training, booking choices and fines (migration 0009)

All paths start with `/api/v1`. "Family" is the learner, and a parent with the learner's consent.

| What | Endpoints | Who |
| :--- | :--- | :--- |
| Theory exams | `/theory/questions`, `/theory/exams` | Staff manage them; learners see active exams without the answers |
| | `POST /theory/exams/{id}/start`, `/theory/attempts/{id}/submit` | The learner |
| Attendance | `POST /training/attendance`, `GET /learners/{id}/attendance` | Staff and the assigned instructor record; the family reads |
| Simulator results | `/simulator/bookings/{id}/results` | Staff and the assigned instructor record; the family reads |
| Recurring lessons | `POST /learners/{id}/lessons/recurring` | As for a single lesson |
| Traffic fines | `POST` and `GET /fleet/fines`, `PATCH /fleet/fines/{id}` | Officers and owners |

- **Recurring lessons:** 5 days in a row at the same time, or none. The refusal names the day that does not fit.
- **Pickup:** `pickup_mode` is `SCHOOL` (default) or `HOME`. `HOME` uses `pickup_address` or the learner's saved location, needs a package with home pickup, and keeps 30 minutes free afterwards instead of 15. Only staff can set `travel_buffer_min`.
- **Slot filters:** `free-slots` and `availability` accept `vehicle_type`, `vehicle_id`, `instructor_id`, `wants_woman_instructor` and `pickup_mode`. Booking still follows the learner's saved woman-instructor choice.
- **Shifts:** lessons and RTO duty must fit the instructor's shift: `MORNING` 06:00 to 13:00, `EVENING` 13:00 to 20:00, or `SPLIT` for both. Change the hours with `MORNING_SHIFT_START`, `MORNING_SHIFT_END`, `EVENING_SHIFT_START` and `EVENING_SHIFT_END`.
- **Absence:** a `NO_SHOW` lesson uses up one lesson of the package.
- **Fines:** the instructor who had the vehicle booked at that time is filled in. Without a booking it stays empty for staff to fill in.
- **Breakdowns:** a vehicle with an open breakdown cannot be booked until it is resolved.
- **Government fee:** it is billed on top of the package price. Set `includes_govt_fee` on a package whose price already covers it; new enrollments copy the setting.
- **Sample data:** in development, `python -m app.db.seed` also adds 6 sample learners with pickup points and a sample theory test. It can be run again safely.

## Phase 11 and 12: automation and advanced integration

Notification reads, unread counts, read/all acknowledgement operations, notification
template discovery, workflow execution visibility for staff,
role-authorized dashboard/search views, explainable scheduling suggestions,
operational alerts, and liveness/readiness/integration health are available through
`/api/v1`.

Users can mute optional messages through `GET` and `PUT /notifications/preferences`.
Messages about bookings, payments and safety are always sent.
Production WebSocket delivery requires a shared multi-instance event broker; the
authenticated `/ws/notifications` connection currently supplies a session-aware
connection endpoint without claiming broker-backed fan-out. Its first message must be
`{"token": "<access token>"}`, as for the live map.

## Phase 9 and 10: finance, payroll, analytics

The backend adds paginated payment and invoice reads, learner-authorized payment
and receipt retrieval, payment-balance checks, sandbox gateway reconciliation
reporting, monthly draft payroll from completed lessons with verified proof events, owner payroll
approval, and owner-only financial/operational analytics. All period filters use
the configured school timezone. See the [API contract](docs/API_CONTRACT.md) for
roles, endpoints, and metric definitions.

No expense API, installment schedule, explicit payment/refund lifecycle,
invoice allocation, or payroll payment recording is enabled because the current
database schema has no durable representation for those workflows. Details and
recommended schema structures are in
[Phase 9 and 10 database requirements](docs/PHASE_9_10_DATABASE_REQUIREMENTS.md).
Gateway processing remains signed, test-mode webhook reconciliation only; the
backend does not create live Razorpay/Cashfree orders or claim that a refund or
salary transfer has been sent.

## Tests

Run the test suite from `backend`:

```powershell
python -m pytest
```

The database tests create a `firstgear_test` database on the server in `DATABASE_URL`, build it with the migrations and drop it afterwards; your own database is never touched. They are skipped when no PostgreSQL is reachable or the variable is not set in the shell. With Docker, nothing needs setting:

```powershell
docker compose exec backend python -m pytest
```

## Logging in locally

Without Telegram or email set up, print the code instead. The seed adds an owner (`+910000000101`) and an officer (`+910000000102`) in development. Request a code with `POST /api/v1/auth/otp/request`, print it, then send it to `POST /api/v1/auth/otp/verify`:

```powershell
docker compose exec backend python -m app.services.auth +910000000101
```

Codes are never stored or logged: the queued message holds `******`, and the real code is worked out only when n8n claims it.

## Alembic and seed data

Alembic reads `DATABASE_URL` from application settings and compares against the models in `app/models`. Create the tables and add the four packages. When `ENVIRONMENT` is `development`, the seed also adds a made-up fleet: 12 cars, 6 scooters, 2 simulators, 10 instructors, an owner and an officer. In production, add the first owner with one SQL `INSERT INTO users`. It is safe to repeat; existing rows are left as they are:

```powershell
alembic upgrade head
python -m app.db.seed
```

After changing a model:

```powershell
alembic revision --autogenerate -m "describe the approved schema change"
```

Review every generated migration before applying it. Autogenerate does not emit triggers, extensions, exclusion constraints, or enum type drops; add those by hand. Coordinate schema changes with the database owner.

## Troubleshooting

- **A setting is missing:** Confirm `.env` exists in `backend` and has every variable from `.env.example`.
- **Driver or module not found:** Activate the project environment and run `pip install -r requirements.txt`.
- **Database health returns 503:** Check that PostgreSQL is running, the database exists, credentials are valid, and the URL uses `postgresql+psycopg`.
- **CORS blocks a local frontend:** Add its exact origin to `CORS_ORIGINS` as a JSON list, then restart Uvicorn. Wildcard origins are not used with credentials.
- **Activation is blocked by PowerShell:** Use the current-process execution policy command above, or call the environment's Python executable directly.
