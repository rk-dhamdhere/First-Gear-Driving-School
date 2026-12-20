# FirstGear frontend

React, TypeScript and Vite. Every screen reads and writes through the FastAPI backend.

## Run it

```sh
docker compose up -d postgres minio backend
npm install
npm run dev
```

Open <http://localhost:5173>. Use `localhost`, not `127.0.0.1`: the backend's CORS list
only has `http://localhost:5173` and `http://localhost:3000`.

`VITE_API_BASE_URL` sets the backend address, without `/api/v1`. The default is
`http://localhost:8000`.

`VITE_DEV_TOOLS=true` shows the page-state switcher on workspace pages in the dev server. It is off by default.

Check a change with `npm test`, `npm run lint` and `npm run build`.

## Sign in

The login asks for a phone number and a 6-digit code. The seed data has:

| Role | Number to type |
| --- | --- |
| Owner | `0000000101` |
| Officer | `0000000102` |
| Instructors | `0000000001` to `0000000010` |
| Learners | `0000000201` to `0000000204`, `0000000207`, `0000000208` (enrolled), `0000000205` (trial), `0000000206` (enquiry) |
| Parent | `0000000301` (demo data only) |

n8n sends the code by WhatsApp. In development, ask for the code on the login page and
then print it:

```sh
docker compose exec backend python -m app.services.auth +910000000101
```

## How it talks to the backend

- `src/lib/http.ts` adds the token, turns error bodies into `ApiError` and signs out on 401.
- `src/lib/api.ts` holds every endpoint. `src/types/domain.ts` holds the types.
- `src/lib/queryClient.ts` refreshes all data after any change.
- `src/lib/time.ts` converts to and from school time (India), whatever the browser uses.
- The server decides who may see what. `src/lib/permissions.ts` only hides buttons.
- `src/lib/useSocket.ts` opens the live map and notification sockets. The token is the first
  message, never part of the URL.
- Course pages read prices and lessons from `GET /packages/public`. Only the marketing text
  is in `src/config/coursePackages.ts`.
- The enrol and contact forms send `POST /enquiries/public`, the only write that needs no
  login. It adds a phone number once and accepts at most 30 an hour for the whole school.
- A booking clash is a 409 that lists free times; the calendar shows them.
- Payments carry an idempotency key per opened form, so a double click books one payment.
  Corrections are adjustments, never edits.

## Not in the backend yet

- the course chosen on the public enrol form: the team confirms it by phone
- saving the pre-trip checklist
- staff accounts, roles and invitations
- RTO duty, waiting time and overtime in payroll
- invoice PDFs
- enquiry source, pick-up time and close reason

Live map positions are simulated. Start them with
`docker compose exec backend python -m app.simulate_gps`.

## Shared UI

- `src/components/ui` holds the shadcn components, coloured by `src/styles/tokens.css`. Run
  `npx shadcn@latest add <name>` for more, then check that the files landed in `src` and
  import `cn` from `@/lib/utils`.
- Use `Modal` for pop-ups and `SelectField` for staff dropdowns (both in
  `src/components/shared`). Learner and public pages keep the phone's own dropdown.
- The cursors are `--cursor-arrow`, `--cursor-link`, `--cursor-grab` and `--cursor-grabbing` in
  `src/index.css`. Use these, not the browser's own. `src/lib/clickWaves.ts` draws the waves on
  a click.

## Calendar

The calendar uses only the free FullCalendar plugins, so it needs no licence. Each vehicle,
instructor or simulator is shown as one "day" of the free time grid; see
`OfficerCalendarPage.tsx`.
