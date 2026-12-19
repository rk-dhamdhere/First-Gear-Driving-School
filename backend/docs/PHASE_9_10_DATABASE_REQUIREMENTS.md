# Phase 9 and 10 database requirements

The implementation reuses the existing finance, enrollment, fleet, scheduling,
training, and audit tables. It adds no SQLAlchemy models or Alembic migrations.
The following features remain blocked until the database owner approves and
deploys the corresponding schema.

## Phase 9: payments, fees, invoices, and transactions

### Payment lifecycle and methods

`payments` is append-only and stores a positive amount, `CASH`/`CARD`/`UPI`,
reference, idempotency key, optional provider transaction ID, receiver, and paid
timestamp. It has no payment status or pending/failed/cancelled lifecycle. `CARD`
does not distinguish credit from debit. Existing desk entries represent recorded
collections; the database cannot represent an attempted or failed payment.

Recommended: add a constrained payment status, payment provider, currency,
recorded/verified timestamps, and a distinct payment-method enum. Keep successful
collection entries append-only and use separate reversal/refund rows. Add a
uniqueness constraint for provider + provider transaction ID if providers do not
guarantee globally unique IDs.

### Installments, allocation, and invoice lifecycle

There are no installment schedules, due dates, allocations from payments to
invoices/installments, invoice status, invoice line items, quantity/unit price,
branch details, or private invoice-document references. Billing totals are
available per learner/enrollment; invoices can be listed and retrieved, but
individual invoice balances cannot be allocated safely when an enrollment has
multiple invoices. The detail endpoint returns 503 in that case rather than
misstating a balance. No overdue-installment endpoint is exposed.

Recommended: add invoice items and due/status fields; installment plan and
installment rows; allocation rows linking payments to invoices/installments;
unique invoice numbering scoped to the financial year/branch; and private
document-storage references. Include database constraints preventing allocations
above the payment and invoice balances.

### Refund workflow and reconciliation

`payment_adjustments` is append-only, signed, and idempotent, but has no refund
request/approval/processing status or provider refund reference. The existing
staff adjustment endpoint records a refund or reversal immediately after checking
the collected amount. It cannot represent a requested or approved-but-unprocessed
refund, nor confirm an external refund transfer. Do not treat it as an approval or
payment-provider refund workflow.

Gateway links have no direct relationship to payments or reconciliation records.
Signed sandbox webhooks create payment rows and append audit details. Amount
mismatches are visible through the reconciliation report; a callback that would
over-collect is retained as an audit exception and is not booked as a collection.
Unknown external transactions cannot be persisted as unmatched transactions.

Recommended: add refund request and provider processing records, explicit
approval actor/timestamp, linked payment and idempotency constraints; add durable
gateway event/reconciliation records with provider event IDs, received payload
hashes, matching status, reviewer, and resolution history. Never store raw card
data, CVV, UPI PIN, or bank credentials.

### Fee configuration

`packages.price` and `enrollments.agreed_price` provide package-fee configuration
and an enrollment-time agreed-price snapshot. Invoices separate school fees,
configured GST, and government licence charges. There are no persisted custom
charges, discount/scholarship records, tax-rule snapshots, vehicle-rental or
re-test/cancellation charges, or enrollment fee-item snapshots.

Recommended: add immutable enrollment charge/discount/tax line snapshots with
approver, reason, currency, and source references. Keep government charges
separate from school revenue.

## Phase 10: payroll, expenses, and analytics

### Payroll

`payroll_runs` stores one period and a status; `instructor_time_entries` stores an
instructor, optional reservation, time interval, hourly-rate snapshot, and
optional payroll run. The API can generate draft payroll only from completed
practical lessons with verified START and END proof events and approve it as
OWNER. It groups actual verified teaching intervals and calculates hourly
compensation with `Decimal`. Instructor access is limited to their own
approved/paid runs.

The schema cannot represent fixed salary, per-session/theory compensation,
approved attendance separate from lesson status, approved overtime, bonuses,
deductions, reimbursements, payroll payment details, payment confirmation, or
individual employee statements for non-instructor staff. `PAID` exists as a
status but has no payment timestamp/reference/actor; the API therefore does not
mark a run paid. A payroll run has a period-level status and no explicit payroll
line/approval history.

Recommended: add employee compensation profiles and versioned rules; approved
attendance/time entries; payroll line items with rate snapshots and component
breakdowns; adjustments/reimbursements and their approval actors; payment
reference/timestamp/actor; and unique employee-period constraints.

### Expenses and branches

There is no expense model, approval lifecycle, receipt association, branch entity,
or branch relationship on the existing financial records. Fuel and maintenance
costs are recorded against vehicles and are included in operational analytics;
they are not duplicated as separate expenses. There is no general expense API or
net cash-flow metric.

Recommended: add branch records and expense rows with category, amount, incurred
date, optional vehicle/employee/branch links, private receipt object key,
submission/approval/rejection/payment states, and append-only action history.
Define an explicit rule linking fleet/payroll expenses to prevent double-counting.

### Metric limitations

Financial reporting uses invoice issuance, recorded payment, adjustment, payroll
period, and package records available in the current schema. Outstanding
receivables are calculated per learner, as in `/owner/kpis`, as of the selected end date. A package
name in package collections is the current package name, not a historical
snapshot. Operational reports expose observed counts and costs; historical
enquiry conversion, exact instructor/resource utilization, rescheduling counts,
and branch metrics are unavailable without status-history, shift-capacity,
rescheduling, and branch data.

## Recommended rollout

1. Approve and migrate payment status, payment allocation, installment, invoice
   lifecycle, refund, and reconciliation tables.
2. Approve and migrate compensation profiles, payroll lines/approval/payment
   history, and expense/branch structures.
3. Backfill or explicitly mark existing records as historical/unknown; do not
   infer payment, refund, or payroll statuses from missing data.
4. Add database uniqueness, check, and foreign-key constraints before enabling
   corresponding workflows.
5. Test migrations on a fresh database and a copy of the previous release before
   deploying.
