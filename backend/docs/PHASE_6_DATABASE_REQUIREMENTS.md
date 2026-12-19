# Phase 6 database requirements

> **Done in migration 0009**, in a simpler form: `theory_questions`, `theory_exams`,
> `theory_exam_questions`, `theory_attempts` (answers are stored on the attempt),
> `simulator_results` and `training_attendance`. Marks per question, difficulty, random
> selection, attempt limits and per-learner eligibility were not added. The text below is
> the original request.

Phase 6 does not add or modify database models or migrations. The following
existing structures support the independently implemented features:

- `lessons` and `reservations`: lesson eligibility and instructor assignment
- `lesson_scorecards`: skill ratings, public feedback and internal instructor feedback
- `enrollments` and `packages`: lesson, simulator and entitlement snapshots
- `mock_test_attempts`: persisted theory/mock-attempt history
- `simulator_sessions`: simulator booking completion state
- `readiness_scores`: advisory readiness inputs and score history

The following features require database-owned structures not present in the
existing schema.

## Theory question bank

- Table: `theory_questions`
- Purpose: store managed question-bank records.
- Fields: id, text, category, topic, difficulty, question_type, options JSONB,
  correct_answer, explanation, marks, active status, timestamps.
- Constraints: one non-empty correct answer; marks greater than zero; valid
  question type and difficulty enums.
- Indexes: topic, category, active status.

## Theory examinations

- Table: `theory_exams`
- Relationship: optional many-to-many learner or enrollment eligibility.
- Fields: id, title, description, duration, total_marks, passing_marks,
  attempt_limit, active status, randomized selection flag, timestamps.
- Tables: `theory_exam_questions` and `theory_exam_eligibility`
- Constraints: positive duration/marks; passing marks within total; unique
  question-per-exam; unique eligibility.

## Theory attempts

- Table: `theory_attempts`
- Fields: id, exam_id, learner_id, enrollment_id, started_at, expires_at,
  submitted_at, marks_obtained, percentage, passed, status.
- Table: `theory_attempt_answers`
- Fields: attempt_id, question_id, selected_answer, marks_obtained.
- Constraints: one submission per attempt; answer question belongs to exam;
  attempt expiry and attempt-limit checks; unique enrollment/exam attempts if
  database policy requires it.
- Indexes: learner, exam, status and started-at.

## Simulator exercise results

- Table: `simulator_exercise_results`
- Relationship: one or more rows per `simulator_sessions.id`.
- Fields: exercise type, performance score, mistakes JSONB, safety violations,
  instructor feedback, duration, completed_at, instructor_id.
- Constraints: score range, valid duration, unique result per exercise/session,
  no completion for cancelled simulator sessions.
- Indexes: session, instructor, exercise type.

## Training attendance

- Table: `training_attendance`
- Fields: id, learner_id, session_type, session_id, attendance status,
  marked_by_user_id, marked_at, reason.
- Constraints: session IDs must belong to learner; unique learner/session/type;
  valid enum; attendance does not consume lesson quota without explicit policy.
- Indexes: learner, session, status.

## Dedicated practical assessments and session reports

If assessment data must outlive a reusable lesson scorecard, database work must
add dedicated assessment and report tables instead of overloading JSON fields.
The existing `lesson_scorecards` is used as the fallback implementation.
Required relationships include lesson, learner, enrollment, instructor and
created/updated audit timestamps.
