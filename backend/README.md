# FirstGear API

Backend foundation for the FirstGear driving school management system. It provides a versioned FastAPI application, PostgreSQL connectivity infrastructure, centralized errors and logging, health checks, the database tables, phone + OTP login with role-based access, learner onboarding (documents and enrollments), booking of lessons, simulator sessions, RTO duty, maintenance and leave, and the automation API for n8n. Scorecard, RTO case and payment endpoints are not built yet.

## Technology stack

- Python 3.11+
- FastAPI and Uvicorn
- PostgreSQL with Psycopg 3
- SQLAlchemy 2.0 and Alembic
- Pydantic v2 and Pydantic Settings
- Pytest and HTTPX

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

Without WhatsApp, print the code instead. The seed adds an owner (`+910000000101`) and an officer (`+910000000102`) in development. Request a code with `POST /api/v1/auth/otp/request`, print it, then send it to `POST /api/v1/auth/otp/verify`:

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
