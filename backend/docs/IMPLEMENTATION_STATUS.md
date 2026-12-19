# Phase 5 implementation status

**Status: IMPLEMENTED WITH DOCUMENTED DATABASE GAPS.**

The Phase 5 scheduling engine uses the existing reservation, vehicle, instructor,
simulator, lesson, and RTO-duty models. It provides availability search, conflict-safe
lesson and simulator booking, rescheduling, cancellation preview and cancellation,
simulator start/complete actions (lessons use the proof code), schedule APIs, RTO-duty resource blocks, instructor
profiles/schedules, weekly-off configuration, and temporary instructor unavailability
blocks through existing reservation records.

The implementation does not create or modify database-owned models or migrations.
Missing exact shift windows, instructor eligibility, dedicated availability history,
and persisted pickup approval are documented in `DATABASE_REQUIREMENTS.md`.

# Phase 4 implementation status

**Status: PARTIALLY IMPLEMENTED — Phase 4 acceptance criteria are not all met.**

Implementation follows the supplied Phase 4 task and the revised architecture blueprint. This implementation did not alter database-owned models or migrations. The GitHub commits integrated while pushing already include the enrollment feature-flag snapshot migration.

## Implemented

- Package list/detail APIs with role-based visibility, filters, sorting, pagination, Decimal prices, owner-only configuration, validation, and audit events.
- Enrollment creation for existing learner profiles, learner-row locking, active duplicate checks, current-schema entitlement snapshots, learner conversion, pending follow-up stop, audit event, and the `enrolled` message in one transaction.
- Enrollment retrieval and learner history for staff, the learner and linked parents.
- Active-to-completed/cancelled status transitions, including cancellation reason auditing.
- Quota reporting for completed lessons, cancellations, recorded deductions, extra lessons/charges, and simulator sessions. No cancellation is automatically deducted.
- Private document upload and retrieval using S3-compatible storage or an explicitly configured development-only local adapter; MIME/signature checks; 10 MiB limit; generated object keys; authorization; verification, rejection, re-verification, audited reason, and short-lived download links.
- Explicit API errors when storage configuration is missing, database persistence fails, or consent cannot be recorded.
- API contract, database requirements, workflow, and README documentation.
- Validation errors return `VALIDATION_ERROR` without echoing rejected input.

## Blocked by database-owned schema

- Enrollment package name and full cancellation-policy snapshot (feature flags are now snapshotted).
- An automatic refresher eligibility check (staff check the licence), because no verified driving-licence type/indicator exists.
- Document expiry, rejection-reason column, original filename/MIME/size in PostgreSQL, updated timestamp, enrollment link, and the additional requested document types.
- Persistent e-signature consent model and fields. `POST /learners/{id}/signature` deliberately returns 503 `CONSENT_SCHEMA_UNAVAILABLE`; an image upload is not treated as consent.
- A database partial unique index on active enrollment per learner. The service uses a learner row lock, but the schema owner must add a database-wide constraint.

See [DATABASE_REQUIREMENTS.md](DATABASE_REQUIREMENTS.md) for precise additions and constraints. The listed unavailable behaviors are not represented as successful.

## Endpoints added

- `GET /packages`, `GET /packages/{package_id}`, `PATCH /packages/{package_id}`
- `POST /enrollments`, `GET /enrollments/{enrollment_id}`, `GET /learners/{learner_id}/enrollments`, `GET /enrollments/{enrollment_id}/quota`
- `PATCH /enrollments/{enrollment_id}/status`
- `POST /documents/upload`, `GET /learners/{learner_id}/documents`
- `POST /documents/{document_id}/verify`, `POST /documents/{document_id}/reject`
- `GET /documents/{document_id}/download`
- `POST /learners/{learner_id}/signature` (explicitly blocked until consent schema exists)

## Validation

- `python -m pip check`: passed.
- `python -m compileall -q app tests`: passed.
- `python -m pytest`: **38 passed, 88 skipped**. PostgreSQL integration tests were skipped because a migrated PostgreSQL instance was not available.
- OpenAPI generation: passed; all required package, enrollment, quota, and document paths were present.
- S3-compatible upload/signing was not exercised against a live provider. Local storage and signed-link behavior are unit tested.
- One existing Starlette/httpx deprecation warning remains.

## Remaining work

1. Database teammate reviews and implements the requirements in `DATABASE_REQUIREMENTS.md`.
2. Enable complete entitlement snapshots, refresher checks, expiry/rejection metadata, and e-signature consent after those migrations land.
3. Configure and test the private production S3-compatible bucket and signed URL behavior.
4. Run the PostgreSQL integration and concurrency tests against the agreed isolated test database.

Phase 5 scheduling was not started.

# Phase 9 — payments, fees, invoices, and transactions

**Status: PARTIALLY IMPLEMENTED — registry, billing reads, balance protection, and
sandbox reconciliation are implemented; approval/lifecycle workflows remain
database-blocked.**

## Implemented

- Enforced `Decimal` payment amounts against the remaining enrollment balance.
  The payable total is the larger of the agreed price and the invoiced school fees
  with GST, plus the invoiced government fees.
- Serialized desk payments, invoice writes, refunds, payment-link registration,
  and gateway webhook collections on the learner row to prevent concurrent
  over-collection.
- Paginated payment and invoice reads, learner/consented-parent authorized
  payment and receipt retrieval, and invoice detail balances when there is one
  invoice per enrollment.
- Refused to invent invoice allocations when multiple invoices exist for an
  enrollment; invoice detail returns an explicit 503 in that case.
- Exposed existing signed sandbox provider reconciliation, duplicate protection,
  amount discrepancy reports, and audit records for gateway collections that
  exceed the current balance. Those are recorded in full and notify OFFICER and
  OWNER, so the excess can be refunded.
- Updated learner billing due to use the same payable total.
- Owner-only financial reporting with timezone-aware date ranges, capped to
  366 days; reports separate issued GST/government fees from collections and
  adjustments.

## Blocked by existing schema/integration

- Installments, allocation rows, invoice due/status/line items, custom charges,
  discounts, and scholarships.
- Pending/failed/cancelled payment states and distinct credit/debit card methods.
- Separate refund request, authorization, processing, and provider refund
  confirmation. Existing signed adjustments remain immediate, audited ledger
  adjustments and are not represented as a refund approval workflow.
- Live gateway order creation and production webhook secrets; current adapters
  are test-mode only and do not initiate real payments.
- Persisting unmatched external gateway transactions or human reconciliation
  decisions beyond audit exceptions.

See `PHASE_9_10_DATABASE_REQUIREMENTS.md` for recommended schema additions and
constraints.

# Phase 10 — payroll, expenses, and analytics

**Status: PARTIALLY IMPLEMENTED — verified lesson-based instructor payroll and
available-data analytics are implemented; general expenses and broader payroll
components are database-blocked.**

## Implemented

- Full-calendar-month draft payroll periods, duplicate-period prevention, and
  idempotent generation from completed practical lessons with verified START
  and END proof events.
- Hourly compensation using verified elapsed time and a copied instructor-rate
  snapshot; OWNER-only payroll review/approval and instructor self-access to
  approved/paid compensation details.
- Owner-only financial analytics for invoice components, gross/net collections,
  refunds, receivables, payment-method totals, package collections, and
  approved payroll liability.
- Owner-only operational dashboard counts for enrollments, instructors,
  completed/scheduled lessons, vehicle costs/downtime, and recorded RTO
  outcomes. Zero denominators return `null`; unavailable metrics are listed,
  not fabricated.

## Blocked by existing schema

- Fixed salary, theory/per-session rates, approved overtime, bonuses, deductions,
  reimbursements, employee payroll lines, payroll payment references, and a
  verified payroll-paid timestamp/actor.
- General expense submission, receipt references, approvals, rejections,
  payment states, and branch associations.
- Net cash flow, branch analytics, historical enquiry-conversion cohorts,
  overdue invoices, exact shift/resource utilization, and rescheduling history.

## Validation

- `python -m compileall -q backend\app backend\tests`: passed.
- `python -m pytest -q -rs` from `backend`: **40 passed, 403 skipped**. All skips
  requiring PostgreSQL report `PostgreSQL is not reachable`; database-backed
  payment, payroll, analytics, concurrency, and prior-phase integration tests
  therefore remain unverified in this environment.
- OpenAPI generation with temporary local validation settings: passed; 143 API
  paths included the payment, reconciliation, payroll, financial analytics, and
  dashboard routes.
- `git diff --check`: passed.
- No model, migration, frontend, or production-data files were changed.

# Phase 6 implementation status

**Status: PARTIALLY IMPLEMENTED — schema-dependent theory, simulator-results
and attendance features are blocked.**

## Implemented

- Learner progress dashboard using enrollment quota, completed/cancelled lessons,
  mock-test history, simulator completion, scorecards and advisory readiness.
- Lesson-level skill assessment creation, retrieval and update with instructor
  assignment and lesson-state validation.
- Session-report submission and update using the existing `lesson_scorecards`
  record, with public/internal separation.
- Training history and skill performance APIs with record-level access checks.
- Theory-history API using the existing `mock_test_attempts` model.
- Simulator progress API using existing `simulator_sessions` completion counts.
- Explicit 503 responses for unavailable theory, simulator-result and attendance
  schemas instead of fake successful responses.

## Missing database dependencies

See `PHASE_6_DATABASE_REQUIREMENTS.md` for dedicated theory question/exam/
attempt, simulator exercise-result and attendance structures.

# Phase 8 implementation status

**Status: PARTIALLY IMPLEMENTED — advanced fleet structures are database-blocked.**

## Implemented

- Vehicle search/detail/update/status/odometer APIs using existing vehicle fields.
- Operational status transitions limited to existing `ACTIVE`, `MAINTENANCE`
  and `RETIRED` statuses.
- Vehicle availability checks reuse active reservations and existing reservation
  exclusion constraints; compliance uses existing insurance, PUC and service
  due dates.
- Maintenance record and fuel record APIs using existing fleet models.
- Breakdown listing, resolution and replacement reassignment APIs.
- Audit events for vehicle registration, updates, status, odometer, maintenance,
  fuel and breakdown actions.
- Phase 8 database dependency report.

## Blocked by database-owned schema

- Vehicle status-history table and allocation lifecycle.
- Maintenance status/start-completion lifecycle.
- Insurance and PUC policy tables.
- Fitness, permit and registration document structures.
- Vehicle inspection and checklist structures.
- Branch, manufacturer, purchase, chassis/engine and allocation fields.

See `PHASE_8_DATABASE_REQUIREMENTS.md`.
