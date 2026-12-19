# Phase 4 backend workflow

## Package configuration

Package reads are routed through `api/v1/endpoints/packages.py` to `services/package_service.py`. The router applies role checks and pagination/filter validation; the service applies visibility and owner-only update rules, locks updated packages, validates nullability, writes before/after audit values, and flushes before the endpoint commits.

The stable `code` is not mutable. Money is represented by `Decimal` and stored in the existing SQLAlchemy `Numeric(10,2)` columns. Package defaults remain an explicit seed operation, not startup behavior.

## Enrollment and quota processing

`POST /enrollments` resolves an existing learner, locks that learner, checks package activity and active-enrollment duplication, then copies the available entitlement columns. It also converts the unified learner profile, stops pending follow-ups, records audit data, and queues the `enrolled` message before one commit. Queue messages with `notify()` or `tell()` only: n8n cannot send any other outbox event.

The row lock serializes concurrent service requests for a learner, but a database partial unique index is still needed for a database-wide guarantee. Numeric entitlements, the late-cancellation flag, and four package feature flags are snapshotted. Package name and full cancellation-policy details are not yet snapshotted. For a Refresher, staff check the driving licence: the database cannot prove it yet.

Quota service calculations are read-only and use lesson/session statuses and the existing per-lesson `quota_deducted` flag. Cancelled lessons are counted separately; no cancellation is automatically deducted. Extra charges are calculated with `Decimal`. `require_quota_available()` is available for future scheduling integration.

## Document lifecycle and storage

Uploads require an enrolled learner profile and multipart fields `learner_id`, `document_type`, and `file`. The API reads at most 10 MiB plus one byte, validates MIME, file signature, and matching filename extension, sanitizes the display filename, and generates a UUID-based object key. PostgreSQL stores the object key and existing verification state; object bytes never enter PostgreSQL. The audit event excludes file contents, filename, and identity numbers.

`app/integrations/storage/` contains the storage protocol, S3-compatible adapter, explicit local-development adapter, and factory:

- `DOCUMENT_STORAGE_BACKEND=local` is accepted only with `ENVIRONMENT=development`. Files are stored under the ignored `.local-private-documents/` directory by default and downloads use five-minute HMAC links.
- `DOCUMENT_STORAGE_BACKEND=s3` requires bucket, region, access key, and secret key. An endpoint URL may be configured for MinIO, R2, or another compatible service. `DOCUMENT_STORAGE_ENDPOINT_URL` is the address for the backend and `S3_ENDPOINT_URL` the one for browsers; both must lead to the same storage. The bucket must remain private with public access blocked; API access is via short-lived signed GET URLs only.
- The default backend is `s3`; missing configuration returns 503. It never silently falls back to local storage.

Configure S3 in `backend/.env` (do not commit credentials):

```dotenv
DOCUMENT_STORAGE_BACKEND=s3
DOCUMENT_STORAGE_BUCKET=firstgear-private-documents
DOCUMENT_STORAGE_REGION=ap-south-1
DOCUMENT_STORAGE_ENDPOINT_URL=
DOCUMENT_STORAGE_ACCESS_KEY_ID=<private-access-key>
DOCUMENT_STORAGE_SECRET_ACCESS_KEY=<private-secret>
```

To explicitly use local development storage:

```dotenv
ENVIRONMENT=development
DOCUMENT_STORAGE_BACKEND=local
```

On upload, the object is written first, then the document row and audit event are flushed. A database flush or commit failure rolls back the database and attempts to delete the object. Cleanup failures are logged with the opaque object key; no success response is returned. Storage outages return an explicit 503.

Verification and rejection update the existing status/reviewer fields and write an audit event. Rejection reason is currently retained only in audit JSON because the document model has no rejection-reason field. Metadata retrieval reads filename, MIME type, and size from private object storage until the database model adds their columns.

E-signature consent is intentionally blocked with 503 `CONSENT_SCHEMA_UNAVAILABLE`. An uploaded signature image does not count as explicit consent. Expiry handling and several requested document types are also blocked by the current schema; see `DATABASE_REQUIREMENTS.md`.

## Validation and tests

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest
```

The PostgreSQL integration tests skip when no migrated database is reachable. The added unit tests cover package audit/validation, enrollment snapshots and duplicate checks, quota arithmetic, file validation, local-storage signatures/path safety, and object cleanup on database failure.
