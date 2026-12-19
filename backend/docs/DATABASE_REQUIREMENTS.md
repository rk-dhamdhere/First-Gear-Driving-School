# Phase 4 database requirements and mismatches

Database models, tables, constraints, and migrations are owned by the database teammate. This implementation does not modify them. The following gaps must be resolved and migrated by that owner before the blocked workflows can be enabled.

## Existing relevant schema

The existing models are in `app/models/onboarding.py`, `app/models/training.py`, `app/models/identity.py`, and `app/models/reliability.py`.

- `packages` already stores code, name, vehicle type, price, lesson quota, duration, simulator quota, extra lesson rate, late-cancellation permission, package-feature flags, active status, and timestamps.
- `learners` is the unified learner identity and may be linked to a login.
- `enrollments` stores learner/package IDs, status, agreed price, lesson quota, duration, simulator quota, extra lesson rate, late-cancellation permission, and four package feature flags copied at enrollment.
- `lessons` stores status, lesson type, quota deduction, cancellation time/reason, learner, and enrollment.
- `simulator_sessions` stores enrollment and session status.
- `learner_documents` stores learner, document type, object key, verification status, reviewer, review time, and creation time.
- `audit_events` is append-only and stores actor, action, entity, JSON details, and timestamp.
- `outbox_events` supports idempotent event delivery and can participate in the enrollment transaction.

Default package definitions exist in `app/db/seed.py`. The application does not seed packages at startup. Execute the documented seed procedure only when the database owner approves it; do not seed production data implicitly.

## Required additions before full acceptance

### Remaining entitlement snapshots

The database branch now adds `includes_road_signs`, `includes_theory_classes`, `includes_home_pickup`, and `includes_licence_help` to `enrollments`, and this implementation snapshots those values. The package name and the exact cancellation-policy values/rules are still not snapshotted. Add those fields and define the authoritative historical values. A later package edit must not change any enrollment entitlement presented to the learner.

### Refresher eligibility

The learner/document schema has no verified driving-licence document type or explicit licence-holder eligibility indicator. Add a verified licence record/type and the fields/relationship required to check refresher eligibility at enrollment time. Until then, the API returns `503 REFRESHER_ELIGIBILITY_UNAVAILABLE`.

### Enrollment concurrency

The service locks the existing learner row before checking for an active enrollment, which serializes application requests for the same learner in PostgreSQL. Add a partial unique index on `enrollments(learner_id) WHERE status = 'ACTIVE'` so writes outside this service cannot violate the invariant. Specify how historical active rows are handled before applying it.

### Document metadata and review

`learner_documents` currently does not persist original filename, MIME type, file size, expiry date, rejection reason, `updated_at`, or optional enrollment association. The document type enum supports only `ID_PROOF`, `ADDRESS_PROOF`, `PHOTO`, and `E_SIGNATURE`, not `LEARNER_PHOTO`, `LEARNERS_LICENCE`, `DRIVING_LICENCE`, or `OTHER_APPROVED`. Add the necessary columns and enum values; retain object bytes only in private object storage.

The current reviewer fields describe only the latest state. Preserve each upload, verification, rejection, and re-verification in `audit_events` (already used) or add a dedicated review-history entity if the database owner requires queryable history. Rejection reason must be persisted without replacing the audit trail.

### E-signature consent

There is no enrollment-consent model or fields on `learner_documents`. Add a consent entity with learner ID, actor ID, timestamp (UTC), consent status, purpose, and optional signature-document reference. Add constraints requiring explicit consent, a valid learner/actor, and a document of the appropriate type when supplied. Define how consent revocation is represented. An image by itself is not evidence of consent.

## Transaction and index requirements

- Enrollment creation must commit the enrollment, learner conversion, audit event, follow-up stop, and idempotent outbox event atomically.
- Package update and its audit event must commit together.
- Document metadata and audit events must commit together. Object storage is external; upload cleanup is attempted if database persistence fails. A future durable cleanup/outbox mechanism may be needed for process crashes between object write and database commit.
- Add indexes for documents by learner and creation time, enrollments by learner/status/creation time, and lessons/simulator sessions by enrollment/status if query plans require them.
- Keep document review state constraints consistent: pending rows have no reviewer timestamp/actor; reviewed rows have both. Define re-verification semantics before changing the status check.
- Consider unique or partial constraints that prevent two active enrollments per learner.

This Phase 4 implementation did not create or modify database-owned models or migrations. The upstream commits integrated from GitHub already include migrations `0004_enrollment_extras.py` and `0006_merge_enrollment_extras_and_phase_4.py`; the former adds the four feature-flag snapshot columns described above.
