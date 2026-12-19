<div align="center">

<img src="docs/assets/banner.svg" alt="FirstGear Driving School Management System" width="100%"/>

<br/>

**The digital backbone for a driving school that has outgrown WhatsApp and a whiteboard timetable.**

<br/>

![Status](https://img.shields.io/badge/status-architecture%20%26%20design-F5B301?style=flat-square)
![Phase](https://img.shields.io/badge/phase-1%20%E2%80%94%20foundation-0B1F3A?style=flat-square)
![Hackathon](https://img.shields.io/badge/built%20for-hackathon-14B8A6?style=flat-square)
![License](https://img.shields.io/badge/license-TBD-lightgrey?style=flat-square)

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-D71F00?style=for-the-badge&logo=sqlalchemy&logoColor=white)
![n8n](https://img.shields.io/badge/n8n-EA4B71?style=for-the-badge&logo=n8n&logoColor=white)
![WhatsApp](https://img.shields.io/badge/WhatsApp_Cloud_API-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)

[Problem](#-the-problem) · [Solution](#-what-we-are-building) · [Features](#-feature-map) · [Architecture](#-architecture) · [Automation](#-automation-layer-n8n) · [Data model](#-data-layer-postgresql) · [Security](#-security--reliability) · [Roadmap](#-roadmap--progress) · [Team](#-team)

</div>

---

## 📌 Overview

**FirstGear** is a busy driving school in Pune that trains about **120 new learners a month** with **12 dual-control cars**, **6 scooters** and **10 instructors**. Today its enquiries live in WhatsApp threads, its timetable on a whiteboard, its learner progress in instructors' heads and its RTO deadlines on the backs of plastic folders.

We are building **one role-based platform** that takes a learner from the first phone call to the day they drive away with a licence, while giving the office a conflict-free timetable, the instructors a mobile workflow and the owner a live view of revenue, dues, fleet costs and pass rates.

> [!NOTE]
> The project is in the **architecture and design phase**. Every visual in this README is a concept illustration of the planned system, not a screenshot of built software.

---

## 🔥 The Problem

<div align="center">
<img src="docs/assets/before-after.svg" alt="Today versus with FirstGear" width="100%"/>
</div>

<br/>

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

<div align="center">
<img src="docs/assets/roles.svg" alt="Four role-specific interfaces" width="100%"/>
</div>

<br/>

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

<div align="center">
<img src="docs/assets/learner-journey.svg" alt="Learner journey from enquiry to licence" width="100%"/>
</div>

---

## 🧭 Feature Map

Core requirements ship on `main`. Agreed enhancements are isolated on `feature/*` branches so integrations can never destabilise the baseline.

| Domain | Core platform (`main`) | Enhancements (`feature/*`) |
| :--- | :--- | :--- |
| **Enquiries & onboarding** | Unified `learners` profile from first contact; one-click trial → enrollment; one-time document vault and phone e-signature; instant search | 3-step n8n follow-ups (Day 1 / Week 1 / Week 2), auto-pause on booking, archive as Cold/Closed |
| **Scheduling & shifts** | Resource calendar (6 AM–8 PM), rotating split shifts with 2 staggered off-days, RTO Duty blocks, quota countdown, < 3 h cancellation rule, database-level zero overlap | 15–30 min turnaround buffers, 5-day recurring slots |
| **Progress & theory** | Mobile post-lesson logging, shared progress for substitutes and parents, road-sign practice tests | Structured scorecard with public vs internal notes, automated WhatsApp/email summaries, simulator & theory gatekeeper |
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

### A look at the timetable

<div align="center">
<img src="docs/assets/timetable-preview.svg" alt="Concept preview of the resource calendar during the 7 AM rush" width="100%"/>
</div>

<br/>

The Officer Desk renders cars, scooters and simulators as columns (or toggles to instructors). Each lesson is followed by a shaded turnaround buffer, RTO Duty blocks lock **both** the instructor and the learner's practice car, and a breakdown moves affected lessons to an idle car after a conflict check. If two bookings race for the same slot, PostgreSQL rejects the loser and the API returns **HTTP 409** with alternatives.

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
        S3[("S3 / R2 / MinIO<br/>documents · invoices")]
    end

    subgraph Auto["🔁 Automation & external"]
        direction TB
        N8N["n8n workflows"]
        WA["WhatsApp Cloud API · Gmail"]
        PAY["Razorpay / Cashfree"]
        GPS["GPS / OBD-II (simulated)"]
    end

    Clients -->|HTTPS + JWT| AUTH
    AUTH --> RULES --> PG
    RULES --> OUTBOX --> PG
    API -->|signed URLs| S3
    OUTBOX -->|signed webhooks| N8N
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
| **Storage** | S3 / Cloudflare R2 / MinIO | IDs, address proofs, photos, e-signatures, vehicle papers, GST PDFs |
| **Messaging & payments** | WhatsApp Cloud API, Gmail, Razorpay / Cashfree | Reminders, OTPs, progress updates, optional UPI payment links |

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
    participant WA as WhatsApp / Gmail

    U->>API: Book lesson
    API->>DB: BEGIN · insert reservation · insert outbox event · COMMIT
    API-->>U: 201 Created
    API->>N: POST webhook (event_id, idempotency key, HMAC)
    N->>N: Skip if event_id already processed
    N->>WA: Send approved template message
    WA-->>N: Delivery status
    N->>API: Report delivery status (service key)
    API->>DB: Mark event delivered
    Note over N,API: Failures retry with backoff, then surface<br/>in the notification centre with a manual retry
```

### Planned workflows

| # | Workflow | Trigger | Action | Stops when |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Enquiry follow-up** | New `ENQUIRY` | WhatsApp at Day 1, Week 1, Week 2 | Trial/enrollment booked, opt-out, or archived Cold/Closed |
| 2 | **Lesson reminder** | Daily schedule | Day-before reminder to learner (and linked parent) | Lesson cancelled |
| 3 | **Post-lesson summary** | Scorecard saved | Public note + skills to learner and parent | Never includes internal instructor notes |
| 4 | **LL eligibility & expiry** | Daily scan | Alert at issue + 30 days and one month before expiry | Test passed or LL renewed |
| 5 | **Breakdown notice** | SOS → officer confirms reassignment | Updated car / time to affected learners | Sent once per confirmed change |
| 6 | **Test-booking balance** | Test booking confirmed | Request pending balance (desk or UPI link) | Payment reconciled via verified webhook |
| 7 | **Service & insurance due** | Daily scan | Reminder to officer before due dates | Service logged / policy renewed |
| 8 | **Waitlist offer** *(Phase 3)* | Peak slot freed | Expiring offer to next opted-in learner | First confirmed booking wins |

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

-- `during` covers the lesson plus its turnaround buffer
ALTER TABLE reservations
  ADD CONSTRAINT no_resource_overlap
  EXCLUDE USING gist (resource_id WITH =, during WITH &&)
  WHERE (status IN ('BOOKED', 'IN_PROGRESS'));

ALTER TABLE reservations
  ADD CONSTRAINT no_instructor_overlap
  EXCLUDE USING gist (instructor_id WITH =, during WITH &&)
  WHERE (instructor_id IS NOT NULL AND status IN ('BOOKED', 'IN_PROGRESS'));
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

### Draft entity-relationship model

> [!IMPORTANT]
> This is the **working draft** for Phase 1. Table and column names will be finalised during schema prep and frozen before the `v1.0-core` tag.

```mermaid
erDiagram
    LEARNERS ||--o{ ENROLLMENTS : "enrolls in"
    LEARNERS ||--o{ PARENT_LEARNER_LINKS : "consents to"
    USERS ||--o{ PARENT_LEARNER_LINKS : "parent account"
    LEARNERS ||--o{ LEARNER_DOCUMENTS : "owns"
    LEARNERS ||--o{ FOLLOW_UPS : "receives"
    PACKAGES ||--o{ ENROLLMENTS : "snapshotted into"
    ENROLLMENTS ||--o{ LESSONS : "consumes quota"
    ENROLLMENTS ||--o{ PAYMENTS : "paid by"
    ENROLLMENTS ||--o{ INVOICES : "billed by"
    INVOICES ||--|{ INVOICE_LINES : "school fee / govt fee"
    ENROLLMENTS ||--o| LL_RECORDS : "tracks"
    LL_RECORDS ||--o{ RTO_TESTS : "attempts"
    RESOURCES ||--o{ RESERVATIONS : "occupied by"
    INSTRUCTORS ||--o{ RESERVATIONS : "assigned to"
    RESERVATIONS ||--o| LESSONS : "realises"
    LESSONS ||--o| SCORECARDS : "logged as"
    RESOURCES ||--o{ VEHICLE_EVENTS : "service / fuel / breakdown"
    RESOURCES ||--o{ FINES : "incurs"
    INSTRUCTORS ||--o{ TIME_ENTRIES : "works"
    USERS ||--o| INSTRUCTORS : "is"

    LEARNERS {
        uuid id PK
        text full_name
        text phone "shared by family"
        enum status "ENQUIRY TRIAL ENROLLED COLD_CLOSED"
        enum vehicle_pref
        bool wants_woman_instructor
        text pickup_location
    }
    ENROLLMENTS {
        uuid id PK
        uuid learner_id FK
        uuid package_id FK
        int lesson_quota "snapshot"
        int lesson_duration_min "snapshot"
        int simulator_quota "snapshot"
        numeric agreed_price "snapshot"
        numeric extra_lesson_rate "snapshot"
        bool allow_late_cancel_deduction "snapshot"
        bool includes_road_signs "snapshot"
        bool includes_theory_classes "snapshot"
        bool includes_home_pickup "snapshot"
        bool includes_licence_help "snapshot"
        enum status "ACTIVE COMPLETED CANCELLED"
    }
    RESERVATIONS {
        uuid id PK
        uuid resource_id FK
        uuid instructor_id FK
        tstzrange during
        enum kind "LESSON SIMULATOR RTO_DUTY MAINTENANCE"
        enum status
    }
    LL_RECORDS {
        uuid id PK
        date issue_date
        date eligible_from "issue + 30 days"
        date expiry_date "verified"
        enum rto_status
    }
    PAYMENTS {
        uuid id PK
        numeric amount
        enum mode "CASH CARD UPI"
        text reference
        uuid adjusts_payment_id FK
    }
```

Cross-cutting tables not drawn above: `otp_sessions`, `audit_events`, `outbox_events`, `notifications`, `payroll_runs`, `waitlist_entries` (Phase 3) and `vehicle_telemetry` (feature branch).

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
| Cost per km | vehicle operating costs ÷ verified distance in the same period (N/A when distance is 0) |
| Revenue | collected, outstanding, refunded and government fees reported separately |

---

## 📁 Repository Structure *(planned)*

```text
First-Gear-Driving-School/
├── backend/                 # FastAPI service
│   ├── app/
│   │   ├── api/             # routers per domain (learners, bookings, rto, billing, fleet)
│   │   ├── core/            # config, security, RBAC
│   │   ├── db/              # session, base, seed.py (packages)
│   │   ├── models/          # SQLAlchemy models
│   │   ├── schemas/         # Pydantic schemas
│   │   ├── services/        # business rules (scheduling, quota, GST, payroll)
│   │   └── events/          # outbox + webhook delivery
│   ├── alembic/             # migrations
│   └── tests/
├── frontend/                # React + Tailwind PWA (owner, officer, instructor, learner)
├── automation/
│   └── n8n/                 # exported workflow JSON + credentials template
├── database/
│   └── docs/                # ERD and constraint notes
├── docs/
│   └── assets/              # README illustrations
├── docker-compose.yml       # postgres, minio, n8n, api, web
└── README.md
```

## ⚡ Getting Started

> [!NOTE]
> The local stack currently runs PostgreSQL, MinIO, n8n and the FastAPI backend. The frontend will be added as it lands.

```bash
git clone https://github.com/rk-dhamdhere/First-Gear-Driving-School.git
cd First-Gear-Driving-School
cp .env.example .env               # then replace every change-me value in .env
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python -m app.db.seed
```

| Service | Address |
| :--- | :--- |
| API docs | http://localhost:8000/docs |
| API + database health | http://localhost:8000/api/v1/health/db |
| n8n | http://localhost:5678 |
| PostgreSQL | `localhost:5433` |
| MinIO (documents) | `localhost:9000` |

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
    branch feature/rto-validity-tracker
    commit id: "LL countdown"
    checkout dev
    merge feature/enquiry-followups
    merge feature/rto-validity-tracker
    commit id: "alembic merge heads"
```

- **`main`** holds the core specification only, tagged `v1.0-core` once tested.
- **`feature/*`**, one per enhancement: `enquiry-followups`, `recurring-slots-buffers`, `rto-validity-tracker`, `gps-incident-alerts`, `breakdown-sos`, `upi-payment-links`.
- **`dev`** integrates verified features for end-to-end demos.
- **Alembic:** freeze the core schema before branching; after merging, run `alembic heads` and create an `alembic merge` revision when needed; never rewrite applied migrations; test upgrades from empty and from the previous release.

---

## 🗺 Roadmap & Progress

| Area | Progress |
| :--- | :--- |
| Architecture & blueprint | ![100%](https://img.shields.io/badge/-100%25-14B8A6?style=flat-square) |
| Figma flows | ![0%](https://img.shields.io/badge/-0%25-lightgrey?style=flat-square) |
| Database | ![0%](https://img.shields.io/badge/-0%25-lightgrey?style=flat-square) |
| Backend | ![0%](https://img.shields.io/badge/-0%25-lightgrey?style=flat-square) |
| Automation (n8n) | ![0%](https://img.shields.io/badge/-0%25-lightgrey?style=flat-square) |
| Frontend | ![0%](https://img.shields.io/badge/-0%25-lightgrey?style=flat-square) |

- [ ] **Phase 1 — Foundation:** auth & RBAC, package configuration, learner onboarding, document vault, audit events
  <br/>*Accept when:* roles cannot reach unauthorised records; enrollment reuses the profile and snapshots entitlements
- [ ] **Phase 2 — Core operations:** calendar, shifts, buffers, simulator slots, progress, RTO dates, payment registry, payroll, KPI exports
  <br/>*Accept when:* concurrent bookings cannot overlap; quota and expiry rules pass boundary tests; owner can reconcile and approve payroll
- [ ] **Phase 3 — Automation:** n8n follow-ups, reminders, expiry alerts, notification centre, breakdown SOS, waitlist
  <br/>*Accept when:* retries never duplicate events; SOS needs confirmed reassignment; waitlist cannot double-book
- [ ] **Phase 4 — Differentiators:** readiness score, proof of lesson, digital passport, simulated GPS / impact alerts, optional fleet health and payment gateway
  <br/>*Accept when:* scores show their inputs; codes expire; links can be revoked; simulations are labelled; webhooks reconcile once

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
| *Teammate* | Backend | FastAPI services, business rules, RBAC |
| *Teammate* | Frontend | React + Tailwind interfaces, resource calendar |
| *Teammate* | Design | Figma flows and design system |

---

<div align="center">

**FirstGear** · built to get every learner from first call to first licence, without a single double-booked car.

<sub>Problem statement: <i>Driving School Management System</i> (FirstGear, Pune). All prices, policies and figures come from the problem statement; payroll, fee and tax rules are proposed defaults pending owner approval.</sub>

</div>
