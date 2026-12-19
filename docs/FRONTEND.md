# FirstGear frontend

React, TypeScript, and Vite foundation for the FirstGear ERP application.

## Development

```sh
npm install
npm run dev
```

## Build

```sh
npm run build
```

The application uses Tailwind CSS v4 and shadcn/ui conventions. Add UI components
with the shadcn CLI; shared Tailwind class merging is available from `@/lib/utils`.

## Officer calendar

The resource-timegrid view uses FullCalendar Premium. Set
`VITE_FULLCALENDAR_LICENSE_KEY` to a license valid for your deployment. No license
key is bundled with this demo. Simulator inventory, availability, sessions, and
learner progress are local demo state and are not persisted to a backend.

## Officer RTO pipeline

The `/officer/rto` board supports a table view, learner-licence readiness alerts,
test booking, and pass/fail follow-up. Pipeline edits and test results are local
demo state and are not persisted. The demo calculates licence expiry six months
after issue; confirm the applicable validity period before connecting this flow
to production data.

## Officer payments and fleet

The `/officer/payments` ledger supports demo split-tender collections, linked
refund adjustments, and a live GST invoice preview with a mock PDF action.
Payment edits, vehicle service/fuel logs, and fines are local demo state and are
not persisted. `/officer/fleet` resolves fine attribution against the lesson
schedule and flags ambiguous or missing matches for review.

## Owner overview

The `/owner/overview` dashboard filters revenue and demo performance metrics by
date range. First-try pass results and cost per kilometre use illustrative demo
assumptions; exported CSVs use the payment fixtures, and PDF output uses the
browser's print-to-PDF flow. The export dialog notes that access is logged.

The `/owner/live-map` view uses simulated vehicle positions and telemetry around
Pune, refreshed locally every 10 seconds. Alert actions are demo-only and do
not dispatch assistance or notify families.

The `/owner/vehicles` health table uses illustrative per-vehicle running costs,
distance, and breakdown history. Drawer health-score inputs are editable demo
state and reset when the page is reloaded.

The `/owner/payroll` workspace provides local payroll review and staff-role
management. Payroll periods, time entries, rate snapshots, approvals, and
invitations are illustrative demo state; invites do not send email or alter
actual access. Staff role changes are also recorded in the owner audit trail.

The `/owner/audit` page is an owner-only, filterable, append-only activity
register with entity history and CSV export. Booking changes, payments/refund
adjustments, document verification, RTO results, payroll approvals, and staff
role changes are recorded in local browser storage. Sensitive document contents
and OTPs are redacted; the officer learner drawer’s Activity tab shows the same
events filtered to that learner.

Role workspaces are guarded by the active demo role; opening another role's URL
shows a permission-denied screen instead of switching roles automatically. In
development, the Page State selector can force loading, empty, error/retry,
booking/payment conflict (409), or permission-denied states on role pages.

The `/instructor/today` page shows the instructor's weekly date strip, assigned
lesson route, pickup links, and learner quick profiles. Instructor-only notes
remain local to the page session. The app includes a PWA manifest and theme color;
it does not currently register a service worker for offline use.

The `/instructor/pre-trip` checklist and Breakdown SOS flow are local demo
interactions. Submissions and replacement-car confirmations are not sent to the
office or persisted to a backend.

The `/instructor/scorecard/:lessonId` page provides local lesson start/end,
skill ratings, separate learner-facing and private notes, and Phase-2 OTP/QR
placeholders. Submitted scorecards are demo state and are not persisted.

The learner portal reuses the phone-and-OTP login (`123456` demo OTP). Demo
learner accounts use generated phone numbers; the login screen lists an adult
learner number and a linked-parent number. The learner shell includes a
parent/learner profile switcher and an adult-learner consent notice. Login,
profile selection, and consent acknowledgements are local demo state and are
not persisted or connected to an identity provider.
The `/learner/onboarding` stepper previews ID proof, address proof, and a photo,
then collects an e-signature and consent. The submitted document status is
illustrative, kept in memory for the current browser session, and not uploaded
or verified by a backend.
The `/learner/book` page shows available vehicle-matched lesson slots, a
woman-instructor filter, recurring weekday previews, and waitlist, reschedule,
and cancellation flows. Booking and waitlist changes are local demo state;
late-cancellation quota impact follows the illustrative package policy.
The `/learner/progress` page shows package quota, learner-licence dates, an
advisory test-readiness checklist, and completed lesson feedback. Instructor
scorecards share skill ratings and public notes with this feed; private notes
are not included. Progress and scorecard records are local session demo state.
The `/learner/practice` page includes illustrated road-sign and traffic-rule
quizzes with explanations and score history, plus a four-session simulator
tracker and slot booking for eligible car packages. Quiz history and simulator
bookings are local session demo state.
The `/learner/payments` page summarizes the selected learner’s course fee and
recorded payments, and provides printable demo receipts with school and
government fees shown separately. UPI balance payments are marked Phase-2 and
are not enabled.

Lesson status changes use the shared `BOOKED → IN_PROGRESS → COMPLETED` lifecycle,
with officer cancellation and no-show reasons recorded in local session state.
Only completed lessons count toward quota, except when the illustrative package
policy explicitly charges a late cancellation or no-show. The demo charges
late cancellations for Car Learner and Car + Licence, but not Two-Wheeler or
Refresher; all four sample packages charge for no-shows. Confirm these policies
before connecting the workflows to production data.
