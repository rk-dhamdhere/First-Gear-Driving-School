# FirstGear API

Backend foundation for the FirstGear driving school management system. This phase provides a versioned FastAPI application, PostgreSQL connectivity infrastructure, centralized errors and logging, health checks, and the Phase 1 and 2 database tables. It does not define authentication or business workflows.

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
```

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

## Tests

Run the test suite from `backend`:

```powershell
python -m pytest
```

`tests/test_schema.py` needs a migrated PostgreSQL and is skipped when none is reachable. It rolls back everything it writes. The other tests do not need a database.

## Alembic and seed data

Alembic reads `DATABASE_URL` from application settings and compares against the models in `app/models`. Create the tables and add the four packages. When `ENVIRONMENT` is `development`, the seed also adds a made-up fleet: 12 cars, 6 scooters, 2 simulators and 10 instructors. It is safe to repeat; existing rows are left as they are:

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

- **`DATABASE_URL` is missing:** Confirm `.env` exists in `backend` and contains a non-empty `DATABASE_URL`.
- **Driver or module not found:** Activate the project environment and run `pip install -r requirements.txt`.
- **Database health returns 503:** Check that PostgreSQL is running, the database exists, credentials are valid, and the URL uses `postgresql+psycopg`.
- **CORS blocks a local frontend:** Add its exact origin to `CORS_ORIGINS` as a JSON list, then restart Uvicorn. Wildcard origins are not used with credentials.
- **Activation is blocked by PowerShell:** Use the current-process execution policy command above, or call the environment's Python executable directly.
