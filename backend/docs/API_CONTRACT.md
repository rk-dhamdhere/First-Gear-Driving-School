# Phase 4 API contract

All paths are below `/api/v1`. Successful responses follow the existing API convention and return the resource directly (or a page object); they are not wrapped in a `data` envelope. Application errors retain `success: false` and `message`; Phase 4 errors also include `error.code` and `error.details`. Request validation errors return HTTP 422 with `VALIDATION_ERROR` and omit rejected input.

All endpoints require the existing HS256 bearer token except the local-storage signed-content route. Role checks read the current role from the database.

## Packages

### `GET /packages`

Roles: OWNER, OFFICER, LEARNER, INSTRUCTOR.

Query parameters: `active` (OWNER only; other roles always see active packages), `vehicle_type` (`CAR` or `SCOOTER`), `offset` (default 0), `limit` (default 50, maximum 100), `sort_by` (`name`, `price`, `lesson_quota`, or `created_at`), and `order` (`asc` or `desc`).

Example:

```http
GET /api/v1/packages?vehicle_type=CAR&sort_by=price&order=asc
Authorization: Bearer <token>
```

Response:

```json
{
  "items": [
    {
      "id": "00000000-0000-0000-0000-000000000001",
      "code": "CAR_LEARNER",
      "name": "Car Learner",
      "vehicle_type": "CAR",
      "price": "7500.00",
      "lesson_quota": 20,
      "lesson_duration_min": 45,
      "simulator_quota": 4,
      "extra_lesson_rate": "450.00",
      "allow_late_cancel_deduction": true,
      "includes_road_signs": true,
      "includes_theory_classes": true,
      "includes_home_pickup": true,
      "includes_licence_help": false,
      "is_active": true,
      "created_at": "2026-01-01T00:00:00Z",
      "updated_at": "2026-01-01T00:00:00Z"
    }
  ],
  "total": 1,
  "offset": 0,
  "limit": 50
}
```

### `GET /packages/{package_id}`

Roles: OWNER, OFFICER, LEARNER, INSTRUCTOR. Non-owners cannot retrieve an inactive package. Returns one `PackageOut`. Missing or hidden packages return 404 `PACKAGE_NOT_FOUND`.

### `PATCH /packages/{package_id}`

Role: OWNER.

Only provided configuration fields are updated. `code` is immutable. Money values are decimal strings/numbers with at most two fractional digits and may not be negative. Lesson quota and duration must be positive; simulator quota cannot be negative. Nullable `vehicle_type` and `extra_lesson_rate` may be cleared; required fields may not be set to null. Changes and before/after values are written to `audit_events` in the same transaction.

Example:

```http
PATCH /api/v1/packages/00000000-0000-0000-0000-000000000001
Authorization: Bearer <owner-token>
Content-Type: application/json

{"price": "8000.00", "lesson_quota": 20, "is_active": true}
```

Returns the updated `PackageOut`. Errors: 403, 404 `PACKAGE_NOT_FOUND`, 422 `INVALID_PACKAGE_CONFIGURATION`.

## Enrollments and quotas

### `POST /enrollments`

Roles: OWNER, OFFICER, LEARNER.

Request: `{"learner_id": "<existing learner UUID>", "package_id": "<active package UUID>"}`. A learner may omit `learner_id`; the service resolves the authenticated user's existing learner profile. Staff must provide it. This endpoint never creates a learner identity.

The service locks the learner row before checking for another active enrollment. It copies agreed price, lesson quota, duration, simulator quota, extra lesson rate, late-cancellation policy, and the four feature flags currently supported by the enrollment schema. It changes the learner to `ENROLLED`, stops unqueued enquiry follow-ups, records an audit event, and creates an outbox event before committing. These writes are in the same database transaction. A later package edit does not alter those copied columns.

Returns HTTP 201 and `EnrollmentOut`. Errors include 404 `LEARNER_NOT_FOUND` / `PACKAGE_NOT_FOUND`, 409 `PACKAGE_INACTIVE` / `DUPLICATE_ACTIVE_ENROLLMENT`, and 503 `REFRESHER_ELIGIBILITY_UNAVAILABLE` for Refresher packages until licence eligibility is represented in the database.

### `GET /enrollments/{enrollment_id}`

Roles: OWNER, OFFICER, LEARNER (own profile), INSTRUCTOR (only if assigned to a lesson for that learner). Returns `EnrollmentOut`; inaccessible or missing records return 404 `ENROLLMENT_NOT_FOUND`.

### `GET /learners/{learner_id}/enrollments`

Uses the same role and record-level access rules. Returns the learner's enrollment history, newest first. Missing or inaccessible profiles return 404 `LEARNER_NOT_FOUND`.

### `PATCH /enrollments/{enrollment_id}/status`

Roles: OWNER, OFFICER. Request status must be `COMPLETED` or `CANCELLED`; cancellation also requires a non-blank `reason`. Only `ACTIVE` can transition. The status and audit event are committed together. Invalid transitions return 409 `INVALID_ENROLLMENT_TRANSITION`.

### `GET /enrollments/{enrollment_id}/quota`

Uses the enrollment record access rules above. Returns:

```json
{
  "total_lessons": 20,
  "completed_lessons": 8,
  "cancelled_lessons": 2,
  "quota_deductions": 1,
  "remaining_lessons": 11,
  "extra_lessons": 0,
  "extra_lesson_charges": "0.00",
  "simulator_required": 4,
  "simulator_completed": 1,
  "simulator_remaining": 3
}
```

Only completed non-extra lessons reduce the included quota; only persisted `quota_deducted` cancellations reduce it otherwise. Cancelled lessons do not count as completed. Extra charges use `Decimal` and the enrollment's snapshotted extra-lesson rate. Missing enrollments return 404 `ENROLLMENT_NOT_FOUND`.

## Documents

Allowed roles for uploads and reads: OWNER, OFFICER, LEARNER. Learners can access only their own learner profile. Parents and instructors have no document access. Upload is allowed only after the learner profile is `ENROLLED`. Staff may upload for a learner. Verification and rejection are OWNER/OFFICER only.

The current schema supports document types `ID_PROOF`, `ADDRESS_PROOF`, `PHOTO`, and `E_SIGNATURE`. It does not yet support `LEARNER_PHOTO`, `LEARNERS_LICENCE`, `DRIVING_LICENCE`, or `OTHER_APPROVED`.

### `POST /documents/upload`

Multipart form fields: `learner_id`, `document_type`, and `file`. Accepted file formats are PDF, JPEG, and PNG, checked against declared MIME type, file signature, and filename extension; maximum size is 10 MiB. The server generates an opaque object key. Returns HTTP 201 and `DocumentOut` in `PENDING` status.

Errors: 403/404 `DOCUMENT_ACCESS_DENIED`, 409 `DOCUMENT_UPLOAD_NOT_ALLOWED`, 413 `FILE_TOO_LARGE`, 422 `INVALID_DOCUMENT_TYPE` / `INVALID_FILE_FORMAT`, 503 `STORAGE_UNAVAILABLE` / `DOCUMENT_PERSISTENCE_UNAVAILABLE`.

### `GET /learners/{learner_id}/documents`

Returns document metadata visible to the caller. Original filename, MIME type, and size are currently read from private object-storage metadata because the database columns requested for them do not exist. Storage outages return 503 `STORAGE_UNAVAILABLE`.

### `POST /documents/{document_id}/verify`

Roles: OWNER, OFFICER. No request body. Sets status to `VERIFIED`, reviewer, and timestamp. A rejected document may be re-verified; this is audited as `document.reverified`. Re-verifying an already verified document returns 409 `DOCUMENT_ALREADY_VERIFIED`.

### `POST /documents/{document_id}/reject`

Roles: OWNER, OFFICER. Request: `{"reason":"Image is not readable"}`. Only pending documents may be rejected. The reason is stored in the audit event because the document table has no rejection-reason column. Blank reasons return 422 `REJECTION_REASON_REQUIRED`; previously reviewed documents return 409 `DOCUMENT_ALREADY_REVIEWED`.

### `GET /documents/{document_id}/download`

Returns `{"download_url":"<short-lived URL>","expires_at":"<UTC timestamp>"}` after record-level authorization. S3-compatible storage generates a five-minute signed GET URL. The explicit local development adapter returns a five-minute HMAC-signed API content URL. The local content route is not included in the public OpenAPI schema and cannot be used when S3 storage is configured.

Errors include 404 `DOCUMENT_NOT_FOUND` / `DOCUMENT_ACCESS_DENIED` and 503 `STORAGE_UNAVAILABLE`.

### `POST /learners/{learner_id}/signature`

Request: `{"consent":true,"purpose":"Enrollment terms","document_id":"<optional UUID>"}`. Requires explicit consent and an enrolled profile. This endpoint currently returns 503 `CONSENT_SCHEMA_UNAVAILABLE`; no success is reported until consent can be persisted with learner, actor, purpose, timestamp, status, and document relationship. Uploading an `E_SIGNATURE` image alone is not consent.

## Error shape

New business-rule errors include a stable code while retaining the legacy message field:

```json
{
  "success": false,
  "message": "The learner already has an active enrollment.",
  "error": {
    "code": "DUPLICATE_ACTIVE_ENROLLMENT",
    "message": "The learner already has an active enrollment.",
    "details": {}
  }
}
```
