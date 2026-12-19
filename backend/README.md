# FirstGear API

Backend foundation for the FirstGear driving school management system. This phase provides a versioned FastAPI application, PostgreSQL connectivity infrastructure, centralized errors and logging, and health checks. It does not define business tables, authentication, or business workflows.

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
│   ├── db/                  # Declarative base and session factory
│   ├── dependencies/
│   ├── models/              # No business models in this phase
│   ├── schemas/
│   ├── services/
│   └── main.py
├── alembic/                 # Migration infrastructure; no migrations yet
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
DATABASE_URL=postgresql+psycopg://postgres:password@localhost:5432/firstgear
CORS_ORIGINS=["http://localhost:3000","http://localhost:5173"]
LOG_LEVEL=INFO
```

Set `DATABASE_URL` to your PostgreSQL connection details and create the `firstgear` database in PostgreSQL before checking the database health endpoint. Do not put production credentials in source control. `DATABASE_URL` must use the `postgresql+psycopg` SQLAlchemy driver.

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

Database health tests use a dependency override; running tests does not require PostgreSQL.

## Alembic (future schema work)

The Alembic environment reads `DATABASE_URL` from application settings and uses the SQLAlchemy declarative metadata. No migrations are included or run in this phase. After the database schema owner and backend team agree on schema ownership, a future revision can be generated with:

```powershell
alembic revision --autogenerate -m "describe the approved schema change"
alembic upgrade head
```

Review every generated migration before applying it. Do not generate or run migrations against the teammate-managed schema without explicit coordination.

## Troubleshooting

- **`DATABASE_URL` is missing:** Confirm `.env` exists in `backend` and contains a non-empty `DATABASE_URL`.
- **Driver or module not found:** Activate the project environment and run `pip install -r requirements.txt`.
- **Database health returns 503:** Check that PostgreSQL is running, the database exists, credentials are valid, and the URL uses `postgresql+psycopg`.
- **CORS blocks a local frontend:** Add its exact origin to `CORS_ORIGINS` as a JSON list, then restart Uvicorn. Wildcard origins are not used with credentials.
- **Activation is blocked by PowerShell:** Use the current-process execution policy command above, or call the environment's Python executable directly.
