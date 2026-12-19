# Phase 8 Database Requirements

Phase 8 is implemented only against the database structures that already exist.
The following structures are required before the complete fleet specification can
be persisted safely. These requirements are for the database developer; no
database models or migrations are changed by this backend implementation.

## Vehicle Status History

- Table: `vehicle_status_history`
- Fields: `id`, `vehicle_id`, `from_status`, `to_status`, `reason`,
  `actor_user_id`, `created_at`
- Foreign keys: vehicles, users
- Indexes: `(vehicle_id, created_at)`
- Purpose: durable audit of manual status changes.

## Vehicle Allocations

- Table: `vehicle_allocations`
- Fields: `id`, `vehicle_id`, `instructor_id`, `allocation_type`,
  `status`, `start_at`, `end_at`, `assigned_by_user_id`, `remarks`, timestamps
- Foreign keys: vehicles, instructors, users
- Unique constraint: prevent duplicate active allocations for the same vehicle,
  instructor and interval
- Indexes: `(vehicle_id, status, start_at)`, `(instructor_id, status, start_at)`
- Purpose: permanent, daily and temporary instructor allocation history.

## Maintenance Lifecycle

The existing `vehicle_maintenance_logs` table has no maintenance status,
scheduled start/end or actual start/completion timestamps. It is not enough to
model a complete maintenance lifecycle.

Recommended additions or dedicated table:

- `maintenance_status`, `maintenance_type`, `scheduled_start_at`,
  `scheduled_end_at`, `actual_start_at`, `actual_completion_at`,
  `reported_issue`, `service_provider`, `approved_by_user_id`,
  `invoice_document_id`, `next_service_date`, `next_service_odometer`, remarks
- Foreign keys: vehicles, reservations, users, document table
- Concurrency: maintenance reservation must use the existing reservation exclusion
  constraint and one maintenance record per reservation

## Insurance Policies

- Table: `vehicle_insurance_policies`
- Fields: policy number, insurer, vehicle, type, coverage, premium, start/end
  dates, document reference, verification status, verified by, timestamps
- Unique constraint: active policy number
- Indexes: `(vehicle_id, end_date)`, `(end_date, verification_status)`

## PUC and Vehicle Documents

- PUC table: vehicle, certificate number, issue/expiry dates, document reference,
  verification status and timestamps.
- Fitness/permit/registration document table: vehicle, document type,
  certificate number, issued/expiry dates, private document reference,
  verification status and audit timestamps.
- Indexes by vehicle and expiry date.

## Inspection Management

- `vehicle_inspections`: vehicle, inspector, type, status, start/completion times,
  odometer, remarks
- `vehicle_inspection_items`: inspection, checklist item, status, observed value,
  remarks
- Foreign keys and indexes for vehicle and inspector history

## Fleet Allocation and Replacement History

The existing breakdown incident table records a replacement vehicle but not a
transfer history or allocation lifecycle. Additional structures are needed for:

- allocation transfer reason and actor
- replacement history for a reservation
- replacement approval and confirmed status
- instructor licence/class compatibility checks

## Missing Vehicle Master Fields

The existing `vehicles` table lacks several fields listed in the Phase 8
blueprint, including manufacturer, manufacturing year, vehicle class,
seating capacity, chassis/engine identifiers, purchase date/cost, ownership
type, branch and vehicle image/document reference. Registration numbers and
odometer/compliance fields should remain unique and non-negative at the
database layer.
