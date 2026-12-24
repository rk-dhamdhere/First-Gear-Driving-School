<div align="center">

# FirstGear Driving School Management System

**The digital backbone for a driving school that has outgrown WhatsApp and a whiteboard timetable.**

[Problem](#-the-problem) · [Solution](#-what-we-are-building) · [Features](#-feature-map) · [Architecture](#-architecture) · [Automation](#-automation-layer-n8n) · [Data model](#-data-layer-postgresql) · [Security](#-security--reliability) · [Roadmap](#-roadmap--progress) · [Team](#-team)

</div>

---

## 📌 Overview

**FirstGear** is a busy driving school in Pune that trains about **120 new learners a month** with **12 dual-control cars**, **6 scooters** and **10 instructors**. Today its enquiries live in WhatsApp threads, its timetable on a whiteboard, its learner progress in instructors' heads and its RTO deadlines on the backs of plastic folders.

We are building **one role-based platform** that takes a learner from the first phone call to the day they drive away with a licence, while giving the office a conflict-free timetable, the instructors a mobile workflow and the owner a live view of revenue, dues, fleet costs and pass rates.

> [!NOTE]
> The database, API, n8n workflows and frontend are built for most of this plan, and every screen uses the API. See [Roadmap & Progress](#-roadmap--progress) for what is missing.

---

## 🔥 The Problem

The problem statement follows one ordinary month at the school. Each scene is a real failure today:

| Scene | What breaks today | What FirstGear must guarantee |
| :--- | :--- | :--- |
| **A nervous beginner calls** | Enquiries are forgotten; trial learners re-fill the same forms | One profile from first contact; documents and e-signature collected once |
| **The 7 AM rush** | 15 learners want 7 AM, an instructor is sick, a car is at the garage | Self-service booking, day-before reminders, quota countdown, **never** two lessons on one car or instructor |
| **Clutch, brake and the hill start** | Progress is lost when an instructor goes on leave | Post-lesson notes visible to any instructor and the paying parent; practice tests with readiness flags |
| **From learner's licence to test day** | The 30-day wait and 6-month LL expiry are tracked on paper | A pipeline from documents to pass; no licence expires unnoticed; same practice car on test day |
| **"Car 7 won't start!"** | Breakdowns strand learners; fines can't be traced to a driver | Papers, services and fuel in one place; instant breakdown routing; every fine traced to whoever was driving |
| **The owner, at month end** | Cash, card and UPI are scattered; no GST separation | GST bills with government fees shown apart; hour-based payroll; daily / weekly / monthly KPIs |

---

## 🚀 What We Are Building

One React codebase serves **four role-tailored interfaces**, all backed by a single FastAPI service and one PostgreSQL source of truth.

### Course packages

| Package | Price | Entitlement |
| :--- | ---: | :--- |
| 🛵 **Two-Wheeler** | ₹3,500 | 10 scooter lessons × 30 min + road-signs class |
| 🚗 **Car Learner** | ₹7,500 | 20 dual-control car lessons × 45 min, home pick-up, theory, 4 simulator sessions |
| 🪪 **Car + Licence** | ₹10,500 | Car Learner + licence form help, RTO test booking, school car on test day |
| 🔁 **Refresher** | ₹700 / lesson | 1 × 60 min lesson for existing licence holders |

Package entitlements (lesson count, duration, simulator requirement, price, extra-lesson rate) are **configurable** and **snapshotted at enrollment**, so a later price change never rewrites an existing learner's contract. Extra lessons cost ₹450 on the car packages and ₹700 on Refresher; Two-Wheeler has no set rate.

### The learner journey

Enquiry → trial lesson (optional) → enrollment → lessons and theory → learner's licence wait → RTO test → licence.

---

## 🧭 Feature Map

Core requirements ship on `main`. Agreed enhancements are isolated on `feature/*` branches so integrations can never destabilise the baseline.

| Domain | Core platform (`main`) | Enhancements (`feature/*`) |
| :--- | :--- | :--- |
| **Enquiries & onboarding** | Unified `learners` profile from first contact; one-click trial → enrollment; one-time document vault and phone e-signature; instant search | 3-step n8n follow-ups (Day 1 / Week 1 / Week 2), auto-pause on booking, archive as Cold/Closed |
| **Scheduling & shifts** | Resource calendar (6 AM–8 PM), rotating split shifts with 2 staggered off-days, RTO Duty blocks, quota countdown, < 3 h cancellation rule, database-level zero overlap | 15–30 min turnaround buffers, 5-day recurring slots |
| **Progress & theory** | Mobile post-lesson logging, shared progress for substitutes and parents, road-sign practice tests | Structured scorecard with public vs internal notes, automated email summaries, simulator & theory gatekeeper |
| **RTO & test day** | Status pipeline from documents to pass; exact practice car on test day; fail → extra lessons and rebooking; pass → review + next course | LL validity countdown with 30-day lock, eligibility and expiry alerts |
| **Fleet** | Vehicle papers, service and insurance reminders, fuel logs, breakdown reassignment, fine attribution, repeat-breakdown tracking | Simulated GPS telemetry, dual-stage impact alert, 6 AM pre-trip check and one-tap SOS |
| **Billing & analytics** | Payment registry (cash/card/UPI, split payments), GST invoices separating government fees, hour-based payroll, owner KPIs and exports | Razorpay/Cashfree UPI links sent by n8n, reconciled by verified webhooks |

<details>
<summary><b>⭐ Standout differentiators (Phase 4)</b></summary>

<br/>

| Differentiator | What it does | Guard-rails |
| :--- | :--- | :--- |
| **QR / OTP proof of lesson** | A 4-digit session code or QR scan starts and ends each lesson | Expiring single-use codes; audited officer override; evidence, not proof of driving quality |
| **RTO test-readiness score** | 0–100 % advisory score from mock tests, simulator sessions, attendance and skill ratings | Configurable weights; shows missing inputs instead of inventing a score; staff keep the final call |
| **Waitlist auto-matcher** | Offers a freed peak slot (e.g. 7 AM) to opted-in learners in queue order | Expiring offers, atomic first-confirmed booking, fallback to next candidate |
| **Fleet health & ₹/km** | Health score and cost per kilometre per vehicle | Shows inputs and window; cost/km is N/A when distance is zero |
| **Digital driving passport** | Revocable, expiring read-only link of hours, km, scores and sign-off | Learner consent required |

</details>

### The timetable

The Officer Desk will show cars, scooters and simulators as columns (or toggles to instructors). Each lesson is followed by a shaded turnaround buffer, RTO Duty blocks lock **both** the instructor and the learner's practice car, and a breakdown moves affected lessons to an idle car after a conflict check. If two bookings race for the same slot, PostgreSQL rejects the loser and the API returns **HTTP 409** with alternatives.

---

## 🏗 Architecture

All clients and automations talk **only** to FastAPI. FastAPI is the only layer allowed to validate and write business data, which keeps PostgreSQL the single source of truth.

```mermaid
flowchart LR
    subgraph Clients["🖥️ React + Tailwind (PWA)"]
        direction TB
        O["Owner Dashboard"]
        F["Officer Desk"]
        I["Instructor PWA"]
        L["Learner / Parent Portal"]
    end

    subgraph API["⚙️ FastAPI + Pydantic"]
        direction TB
        AUTH["Phone OTP · JWT · RBAC"]
        RULES["Scheduling · Quota · RTO · GST · Payroll rules"]
        OUTBOX["Event outbox"]
    end

    subgraph Data["🗄️ Data"]
        direction TB
        PG[("PostgreSQL<br/>EXCLUDE USING gist · JSONB")]
        S3[("S3 / R2 / MinIO<br/>documents")]
    end

    subgraph Auto["🔁 Automation & external"]
        direction TB
        N8N["n8n workflows"]
        WA["Telegram Gateway · Email (SMTP)"]
        PAY["Razorpay / Cashfree (sandbox)"]
        GPS["GPS / OBD-II (simulated)"]
    end

    Clients -->|HTTPS + JWT| AUTH
    AUTH --> RULES --> PG
    RULES --> OUTBOX --> PG
    API -->|signed URLs| S3
    OUTBOX -->|webhook + secret| N8N
    N8N -->|service API key| API
    N8N --> WA
    PAY -->|verified webhooks| API
    GPS -->|pings| API
    API -.->|WebSockets| O
```

### Tech stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend** | React.js, Tailwind CSS, PWA | Role-tailored web and mobile views; native resource calendar; loading / empty / error / conflict / permission-denied states |
| **Backend** | Python, FastAPI, Pydantic | Business rules, RBAC, validation, webhooks, invoice splitting |
| **ORM & migrations** | SQLAlchemy, Alembic | Relational models and versioned migrations across `main` and `feature/*` |
| **Database** | PostgreSQL | Exclusion constraints for zero double-booking, JSONB skill rubrics, append-only audit log |
| **Automation** | n8n | Time-based and event-driven workflows for messaging, follow-ups and alerts |
| **Realtime** | WebSockets, GPS / OBD-II (simulated for demo) | Live owner map, distance, speed, fine tracing |
| **Storage** | S3 / Cloudflare R2 / MinIO | IDs, address proofs, photos and e-signatures |
| **Messaging & payments** | Telegram Gateway (login codes), SMTP email, Razorpay / Cashfree (sandbox) | Reminders, OTPs, progress updates, optional UPI payment links |

---

## 🔁 Automation Layer (n8n)

n8n never writes to the database directly. FastAPI records every business event in an **outbox table inside the same transaction** as the change, then delivers it to n8n over an authenticated webhook. Scheduled jobs call back into FastAPI with a restricted service key.

```mermaid
sequenceDiagram
    autonumber
    participant U as Officer / Learner
    participant API as FastAPI
    participant DB as PostgreSQL
    participant N as n8n
    participant WA as Email / Telegram

    U->>API: Book lesson
    API->>DB: BEGIN · insert reservation · insert outbox event · COMMIT
    API-->>U: 201 Created
    API->>N: POST webhook (event_id, idempotency key, secret header)
    N->>API: Claim the message (service key)
    API-->>N: Message, or "already claimed, do not send"
    N->>WA: Send message
    WA-->>N: Delivery status
    N->>API: Report delivery status (service key)
    API->>DB: Mark event delivered
    Note over N,API: Failures retry with backoff, then surface<br/>in the notification centre with a manual retry
```

### Workflows

Import files and setup steps are in [`automation/n8n`](automation/n8n/README.md).

| Workflow | Trigger | Action | Stops when | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Enquiry follow-up** | New `ENQUIRY` | Email at Day 1, Week 1, Week 2 | Trial/enrollment booked, opt-out, or archived Cold/Closed | Ready |
| **Lesson reminder** | Hourly, 16:00 to 20:00 | Day-before reminder to the learner | Lesson cancelled | Ready |
| **Post-lesson summary** | Scorecard saved | Public note to the learner, never the internal one | Sent once per lesson | Ready |
| **LL eligibility & expiry** | Three scans a day | Alert at issue + 30 days and one month before expiry | Test passed or LL renewed | Ready |
| **Breakdown notice** | SOS, then officer confirms reassignment | Updated car or time to affected learners | Sent once per confirmed change | Ready (sent by `message-delivery`) |
| **Waitlist offer** | Lesson cancelled | 30-minute offer to the next waiting learner | First confirmed booking wins | Ready |
| **Test-booking balance** | Test booking confirmed | Request pending balance (desk or UPI link) | Payment reconciled via verified webhook | Planned |
| **Service & insurance due** | Daily scan | Reminder to officer before due dates | Service logged / policy renewed | Planned |

Reliability rules: event IDs and idempotency keys, bounded retries with backoff, failure logs, a manual retry button, stored consent and delivery status, and no duplicate payments or messages on replay.

---

## 🗄 Data Layer (PostgreSQL)

### Design principles

- **One learner identity, many enrollments.** A returning learner (Two-Wheeler → Car + Licence, or a Refresher) reuses the same profile and still-valid verified documents.
- **Every time-bound use of a resource is a reservation.** Lessons, buffers, simulator sessions, RTO duty and maintenance all occupy a `tstzrange`, so one family of constraints prevents every kind of overlap.
- **The database is the last line of defence.** Frontend availability is a hint; the exclusion constraint is the guarantee.
- **Nothing financial is deleted.** Corrections are linked adjustments, and every sensitive change lands in an append-only `audit_events` table.
- **Policies are data.** Package rules, cancellation windows, tax rates and payroll rates are configured and snapshotted, never hard-coded.

### Zero double-booking, enforced by the database

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- occupied_range covers the booking plus its travel buffer
ALTER TABLE reservations
  ADD CONSTRAINT ex_reservations_vehicle_id_overlap
  EXCLUDE USING gist (vehicle_id WITH =, occupied_range WITH &&)
  WHERE (is_active);

-- The same constraint exists for instructor_id and simulator_id
```

```mermaid
sequenceDiagram
    participant A as Officer A
    participant B as Learner B
    participant API as FastAPI
    participant DB as PostgreSQL

    par Same slot, same moment
        A->>API: Book Car 2, 7:30–8:15
        B->>API: Book Car 2, 7:40–8:25
    end
    API->>DB: INSERT reservation (A)
    DB-->>API: ✅ committed
    API->>DB: INSERT reservation (B)
    DB-->>API: ❌ exclusion_violation
    API-->>A: 201 Created
    API-->>B: 409 Conflict + 3 alternative slots
```

### Entity-relationship model

The main tables and columns. The models in [`backend/app/models`](backend/app/models) have all of them.

```mermaid
erDiagram
    USERS ||--o| INSTRUCTORS : "is"
    USERS ||--o| LEARNERS : "logs in as"
    USERS ||--o{ PARENT_LEARNER_LINKS : "parent account"
    LEARNERS ||--o{ PARENT_LEARNER_LINKS : "consents to"
    LEARNERS ||--o{ LEARNER_DOCUMENTS : "owns"
    LEARNERS ||--o{ FOLLOW_UP_LOGS : "receives"
    LEARNERS ||--o{ ENROLLMENTS : "enrolls in"
    PACKAGES ||--o{ ENROLLMENTS : "snapshotted into"
    ENROLLMENTS ||--o{ LESSONS : "consumes quota"
    ENROLLMENTS ||--o{ SIMULATOR_SESSIONS : "consumes quota"
    ENROLLMENTS ||--o{ INVOICES : "billed by"
    ENROLLMENTS ||--o{ PAYMENTS : "paid by"
    PAYMENTS ||--o{ PAYMENT_ADJUSTMENTS : "corrected by"
    ENROLLMENTS ||--o{ RTO_CASES : "tracks"
    ENROLLMENTS ||--o{ WAITLIST_ENTRIES : "waits with"
    WAITLIST_ENTRIES ||--o{ WAITLIST_OFFERS : "is offered"
    VEHICLES ||--o{ RESERVATIONS : "occupied by"
    SIMULATORS ||--o{ RESERVATIONS : "occupied by"
    INSTRUCTORS ||--o{ RESERVATIONS : "assigned to"
    RESERVATIONS ||--o| LESSONS : "realises"
    RESERVATIONS ||--o| SIMULATOR_SESSIONS : "realises"
    LESSONS ||--o| LESSON_SCORECARDS : "logged as"
    VEHICLES ||--o{ FUEL_LOGS : "uses"
    VEHICLES ||--o{ VEHICLE_MAINTENANCE_LOGS : "serviced in"
    VEHICLES ||--o{ BREAKDOWN_INCIDENTS : "breaks down in"
    VEHICLES ||--o{ TRAFFIC_FINES : "incurs"

    LEARNERS {
        uuid id PK
        uuid user_id FK
        text full_name
        text phone "shared by family"
        enum status "ENQUIRY TRIAL ENROLLED COLD_CLOSED"
        bool wants_woman_instructor
    }
    ENROLLMENTS {
        uuid id PK
        uuid learner_id FK
        uuid package_id FK
        int lesson_quota "snapshot"
        int lesson_duration_min "snapshot"
        int simulator_quota "snapshot"
        numeric agreed_price "snapshot"
        enum status "ACTIVE COMPLETED CANCELLED"
    }
    RESERVATIONS {
        uuid id PK
        enum reservation_type "LESSON SIMULATOR RTO_DUTY MAINTENANCE INSTRUCTOR_OFF"
        uuid vehicle_id FK
        uuid instructor_id FK
        uuid simulator_id FK
        tstzrange occupied_range "with buffer"
        bool is_active
    }
    RTO_CASES {
        uuid id PK
        uuid enrollment_id FK
        enum status
        date ll_issue_date
        date ll_eligibility_date "issue + 30 days"
        date ll_expiry_date
        uuid assigned_practice_vehicle_id FK
    }
    PAYMENTS {
        uuid id PK
        uuid enrollment_id FK
        numeric amount
        enum method "CASH CARD UPI"
        text idempotency_key
    }
    PAYMENT_ADJUSTMENTS {
        uuid id PK
        uuid adjusts_payment_id FK
        numeric amount "signed"
        text reason
    }
```

Not drawn: `otp_sessions`, `audit_events`, `outbox_events`, `notifications`, `payroll_runs`, `instructor_time_entries`, `mock_test_attempts`, the theory, attendance, simulator result, consent and preference tables, and the Phase 4 tables.

### Lifecycles (validated server-side)

```mermaid
stateDiagram-v2
    direction LR
    state "Learner" as LRN {
        [*] --> ENQUIRY
        ENQUIRY --> TRIAL
        ENQUIRY --> ENROLLED : direct
        TRIAL --> ENROLLED
        ENQUIRY --> COLD_CLOSED : no response
        TRIAL --> COLD_CLOSED
        COLD_CLOSED --> ENQUIRY : reopened
    }
    state "RTO pipeline" as RTO {
        [*] --> DOCUMENTS_PENDING
        DOCUMENTS_PENDING --> WAITING : LL issued
        WAITING --> ELIGIBLE : day 30
        ELIGIBLE --> TEST_BOOKED
        TEST_BOOKED --> PASSED
        TEST_BOOKED --> FAILED
        FAILED --> ELIGIBLE : extra lessons, rebook while LL valid
        ELIGIBLE --> EXPIRED : LL expiry
        EXPIRED --> DOCUMENTS_PENDING : renew + reverify
    }
```

Lessons move `BOOKED → IN_PROGRESS → COMPLETED` or `CANCELLED / NO_SHOW`, recording who cancelled, when, why and the quota impact. Only completed lessons count as completed.

---

## 🔐 Role-Based Access

| Capability | Owner | Officer | Instructor | Learner / Parent |
| :--- | :-: | :-: | :-: | :-: |
| Revenue, profit, payroll totals, KPI exports | ✅ | ❌ | ❌ | ❌ |
| Live GPS map, impact / SOS alerts | ✅ | 🔶 alerts | ❌ | ❌ |
| Enquiry CRM, learner search & history | ✅ | ✅ | 🔶 assigned learners | ❌ |
| Verify documents, edit RTO / LL dates | ✅ | ✅ | ❌ | ❌ |
| Full timetable control & reassignment | ✅ | ✅ | ❌ | ❌ |
| Own schedule | ✅ | ✅ | ✅ | ✅ |
| Book / reschedule own lessons (≥ 3 h before) | — | ✅ | ❌ | ✅ |
| Log scorecard, internal notes | ❌ | ❌ | ✅ | ❌ |
| Read internal instructor notes | ✅ | ✅ | ✅ | ❌ |
| Record payments, issue GST bills | ✅ | ✅ | ❌ | ❌ |
| View own receipts and dues | — | — | — | ✅ |
| Approve payroll, manage roles | ✅ | ❌ | ❌ | ❌ |
| Override database double-booking | ❌ | ❌ | ❌ | ❌ |

🔶 = limited scope. Linked parents see only what the learner (or guardian, for minors) has authorised.

---

## 🛡 Security & Reliability

- 📱 **Auth:** phone OTP with expiry and rate limits, short-lived JWTs, server-side RBAC and record ownership on every endpoint
- 📄 **Documents:** private object storage, upload validation, short-lived signed URLs, no IDs or OTPs in logs
- 🧾 **Money:** append-only ledger, linked reversals instead of deletes, payment webhooks verified by signature and reconciled against provider transaction IDs (never a client redirect)
- 🔁 **Automation:** transactional outbox, idempotent consumers, bounded retries, manual retry from the notification centre
- 📍 **Telemetry:** restricted to authorised staff and duty windows; missing or conflicting driver attribution is flagged for review, never auto-assigned
- 🚨 **Incidents:** impact alerts need human confirmation and never delay emergency help; demo telemetry is clearly labelled as simulated
- 🧮 **Tax:** GST rates and government-fee lines are configuration, verified with the school's accountant

### KPI definitions

| KPI | Formula |
| :--- | :--- |
| Enquiry conversion | enrolled enquiries ÷ eligible enquiries in the cohort (denominator shown) |
| First-try pass rate | first-attempt passes ÷ learners with a recorded first attempt in the period |
| Cost per km | fuel and maintenance costs ÷ odometer distance in the same period (N/A when distance is 0) |
| Revenue | collected, outstanding, refunded and government fees reported separately |

---

## 📁 Repository Structure

```text
First-Gear-Driving-School/
├── backend/                 # FastAPI service
│   ├── app/
│   │   ├── api/             # versioned routers and endpoints
│   │   ├── core/            # settings, logging, errors
│   │   ├── db/              # session, base, seed.py (packages, sample fleet)
│   │   ├── dependencies/    # login and role checks
│   │   ├── models/          # SQLAlchemy models
│   │   ├── schemas/         # Pydantic schemas
│   │   └── services/        # business rules, outbox delivery
│   ├── alembic/             # migrations
│   └── tests/
├── automation/
│   └── n8n/                 # exported workflow JSON, without credentials
├── docs/
│   └── FRONTEND.md          # what each screen does and how it talks to the API
├── src/                     # React frontend, with package.json and vite.config.ts in the root
├── docker/
│   └── postgres/            # database extensions
├── docker-compose.yml       # postgres, minio, n8n, backend
└── README.md
```

## ⚡ Getting Started

> [!NOTE]
> The local stack currently runs PostgreSQL, MinIO, n8n and the FastAPI backend. The frontend runs separately, as shown below. API details, local login and tests are in [`backend/README.md`](backend/README.md).

```bash
git clone https://github.com/rk-dhamdhere/First-Gear-Driving-School.git
cd First-Gear-Driving-School
cp .env.example .env               # then replace every change-me value in .env
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python -m app.db.seed
```

To run the frontend:

```bash
npm install
npm run dev
```

| Service | Address |
| :--- | :--- |
| Frontend | http://localhost:5173 |
| API docs | http://localhost:8000/docs |
| API + database health | http://localhost:8000/api/v1/health/db |
| n8n | http://localhost:5678 |
| PostgreSQL | `localhost:5433` |
| MinIO (documents) | `localhost:9000` |

To put a free demo online, follow [`docs/DEMO_HOSTING.md`](docs/DEMO_HOSTING.md).

---

## 🌿 Branching & Migrations

```mermaid
gitGraph
    commit id: "core schema"
    commit id: "core features"
    commit id: "v1.0-core" tag: "v1.0-core"
    branch dev
    checkout main
    branch feature/enquiry-followups
    commit id: "n8n follow-ups"
    checkout main
    branch feature/phase4-differentiators
    commit id: "readiness score"
    checkout dev
    merge feature/enquiry-followups
    merge feature/phase4-differentiators
    commit id: "alembic merge heads"
```

- **`main`** holds the core specification only, tagged `v1.0-core` once tested.
- **`feature/*`**, one per enhancement, such as `feature/enquiry-followups` or `feature/phase4-differentiators`.
- **`dev`** integrates verified features for end-to-end demos.
- **Alembic:** freeze the core schema before branching; after merging, run `alembic heads` and create an `alembic merge` revision when needed; never rewrite applied migrations; test upgrades from empty and from the previous release.

---

## 🗺 Roadmap & Progress

| Area | Status |
| :--- | :--- |
| Database | Built: 48 tables with migrations |
| Backend | Built, except the parts listed below |
| Automation (n8n) | 7 workflows ready to import; not yet tested with real Telegram and mail accounts |
| Frontend | Public site and all role workspaces, connected to the API. See [`docs/FRONTEND.md`](docs/FRONTEND.md) |

| Phase | Covers | Backend status |
| :--- | :--- | :--- |
| **1. Foundation** | Login and roles, packages, onboarding, document vault, audit events | Done |
| **2. Core operations** | Bookings, buffers, simulator slots, scorecards, RTO dates, invoices and payments, KPI exports | Done, except parts of payroll |
| **3. Automation** | Follow-ups, reminders, licence alerts, breakdown SOS, waitlist | Done |
| **4. Differentiators** | Readiness score, proof of lesson, digital passport, simulated GPS and impact alerts, fleet health, sandbox payment links | Done |

**Not built yet**

- Connecting the frontend to the API
- Payroll beyond hourly lesson pay (fixed salary, overtime, deductions, marking a run as paid)

### 🎬 Demo story

```mermaid
flowchart LR
    A["📞 Capture enquiry"] --> B["📝 Convert to enrollment"]
    B --> C["📅 Book conflict-free lesson"]
    C --> D["🚨 Car breaks down → confirm replacement"]
    D --> E["⭐ Log scorecard"]
    E --> F["✅ Readiness + LL eligibility"]
    F --> G["💳 Test booking + payment"]
    G --> H["📊 Owner KPIs + export"]
```

GPS and payment integrations stay simulated or sandboxed wherever real hardware or provider access is unavailable.

<details>
<summary><b>🧪 Pre-release test checklist</b></summary>

<br/>

- [ ] 30-day eligibility, calendar-month expiry, leap years and expiry-day boundaries in the school timezone (Asia/Kolkata)
- [ ] Simultaneous booking, buffer overlaps, simulator capacity, recurring series and the 3-hour cutoff
- [ ] Package quotas, payroll exceptions, duplicate webhooks, retries, refunds and failed payments
- [ ] Role restrictions, parent consent, private notes, document access and audit integrity
- [ ] Migrations on fresh and existing databases, plus role-specific end-to-end flows
- [ ] Business policies confirmed with the owner (proposed defaults are not legal or tax advice)

</details>

---

## 👥 Team

| Member | Role | Focus |
| :--- | :--- | :--- |
| **Rishikesh Dhamdhere** · [@rk-dhamdhere](https://github.com/rk-dhamdhere) | Automation & Database | n8n workflows, PostgreSQL schema, constraints, Alembic migrations |
| **Shubham Jadhav** · [@shubham-19-git](https://github.com/shubham-19-git) | Backend | FastAPI services, business rules, RBAC |
| **Sohan Darde** · [@sohandarde](https://github.com/sohandarde) | Frontend | React + Tailwind interfaces, resource calendar |
| *Teammate* | Design | Figma flows and design system |

---

<div align="center">

**FirstGear** · built to get every learner from first call to first licence, without a single double-booked car.

<sub>Problem statement: <i>Driving School Management System</i> (FirstGear, Pune). All prices, policies and figures come from the problem statement; payroll, fee and tax rules are proposed defaults pending owner approval.</sub>

</div>
