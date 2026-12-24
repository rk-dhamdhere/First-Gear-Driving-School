export type LearnerStatus = 'ENQUIRY' | 'TRIAL' | 'ENROLLED' | 'COLD_CLOSED'
export type VehicleType = 'CAR' | 'SCOOTER'
export type LessonStatus = 'BOOKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW'
export type BookingKind = 'LESSON' | 'SIMULATOR' | 'RTO_DUTY' | 'MAINTENANCE' | 'INSTRUCTOR_OFF'
export type PickupMode = 'HOME' | 'SCHOOL'
export type ShiftType = 'MORNING' | 'EVENING' | 'SPLIT'
export type PaymentMethod = 'CASH' | 'CARD' | 'UPI'
export type ProofPhase = 'START' | 'END'

export interface SessionUser {
  id: string
  full_name: string
  phone: string
  role: 'OWNER' | 'OFFICER' | 'INSTRUCTOR' | 'LEARNER' | 'PARENT'
}

export interface Learner {
  id: string
  name: string
  phone: string
  email: string | null
  area: string
  status: LearnerStatus
  vehicle: VehicleType | null
  wantsWomanInstructor: boolean
  hasLicence: boolean | null
  createdAt: string
  hasLogin: boolean
}

export interface Package {
  id: string
  slug: string
  name: string
  price: number
  detail: string
  /** null: any vehicle (refresher). */
  vehicle: VehicleType | null
  lessonQuota: number
  durationMinutes: number
  simulatorQuota: number
  extraLessonRate: number | null
  roadSigns: boolean
  theoryClasses: boolean
  homePickup: boolean
  licenceHelp: boolean
  /** false: the government licence fee is charged on top of the price. */
  governmentFee: boolean
}

export interface Vehicle {
  id: string
  name: string
  type: VehicleType
  model: string
}

export interface FleetVehicle extends Vehicle {
  registration: string
  status: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED'
  insuranceDue: string | null
  pucDue: string | null
  serviceDue: string | null
  odometer: number
}

export interface Instructor {
  id: string
  name: string
  gender: 'FEMALE' | 'MALE' | 'OTHER'
  shiftType: ShiftType
  /** 1 is Monday, 7 is Sunday. */
  weeklyOffDays: number[]
}

/** A reservation, in school time. `id` is the reservation's; a lesson also has its own `lessonId`. */
export interface Booking {
  id: string
  kind: BookingKind
  vehicleId: string | null
  instructorId: string | null
  simulatorId: string | null
  startAt: string
  endAt: string
  date: string
  startTime: string
  durationMinutes: number
  bufferMinutes: number
}

export interface Lesson extends Booking {
  kind: 'LESSON'
  lessonId: string
  learnerId: string
  enrollmentId: string | null
  lessonType: 'TRIAL' | 'COURSE' | 'EXTRA' | 'REFRESHER'
  status: LessonStatus
  pickupMode: PickupMode
  pickupAddress: string | null
}

// From here on, the fields are exactly as the API sends them.

export interface Enrollment {
  id: string
  learner_id: string
  package_id: string
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
  lesson_duration_min: number
  agreed_price: string
  allow_late_cancel_deduction: boolean
  includes_home_pickup: boolean
  includes_govt_fee: boolean
}

export interface Quota {
  total_lessons: number
  completed_lessons: number
  quota_deductions: number
  remaining_lessons: number
  simulator_required: number
  simulator_completed: number
  simulator_remaining: number
}

export interface Payment {
  id: string
  enrollment_id: string
  amount: string
  method: PaymentMethod
  reference: string | null
  paid_at: string
  adjustments: { id: string; amount: string; reason: string; created_at: string }[]
}

export interface Invoice {
  id: string
  enrollment_id: string
  kind: 'COURSE' | 'EXTRA'
  invoice_number: string
  school_fee_amount: string
  gst_amount: string
  govt_licence_fee_amount: string
  total_amount: string
  issued_at: string
}

export interface Billing {
  invoices: Invoice[]
  payments: Payment[]
  invoiced: string
  received: string
  due: string
}

/** A learner with their course. Everything but the learner is null before enrolment. */
export interface LearnerRecord extends Learner {
  enrollment: Enrollment | null
  course: Package | null
  quota: Quota | null
  billing: Billing | null
}

export interface Slot {
  start_at: string
  end_at: string
  vehicle_id: string | null
  instructor_id: string | null
  simulator_id: string | null
}

export type DocumentType = 'ID_PROOF' | 'ADDRESS_PROOF' | 'PHOTO' | 'E_SIGNATURE'

export interface LearnerDocument {
  id: string
  document_type: DocumentType
  status: 'PENDING' | 'VERIFIED' | 'REJECTED'
  created_at: string
}

export type RtoStage = 'DOCUMENTS_PENDING' | 'WAITING' | 'ELIGIBLE' | 'TEST_BOOKED' | 'PASSED' | 'FAILED' | 'EXPIRED'

export interface RtoCase {
  id: string
  enrollment_id: string
  status: RtoStage
  ll_issue_date: string | null
  ll_eligibility_date: string | null
  ll_expiry_date: string | null
  assigned_practice_vehicle_id: string | null
  rto_duty_reservation_id: string | null
  licence: 'waiting' | 'eligible' | 'expiring_soon' | 'expired' | null
  days_until_expiry: number | null
}

export interface Readiness {
  /** null when an input has no data yet. */
  score: string | null
  inputs: Record<string, { value: number; count: number }>
  missing_inputs: string[]
  flag: 'MISSING_INPUTS' | 'BELOW_THRESHOLD' | null
}

export interface HistoryItem {
  lesson_id: string
  reservation_id: string
  status: LessonStatus
  start_at: string
  end_at: string
  skill_ratings: Record<string, number>
  public_note: string | null
}

export interface Progress {
  package_name: string | null
  total_allocated_lessons: number
  completed_lessons: number
  remaining_lessons: number
  practical_progress_percentage: number
  theory_progress_percentage: number
  simulator_progress_percentage: number
  skill_performance: { skill: string; average_rating: number; latest_rating: number; assessment_count: number }[]
}

export interface Maintenance {
  id: string
  vehicle_id: string
  service_date: string
  description: string
  odometer_km: number
  cost: string
}

export interface FuelRecord {
  id: string
  vehicle_id: string
  filled_at: string
  litres: string
  cost: string
  odometer_km: number
}

export interface Fine {
  id: string
  vehicle_id: string
  challan_number: string
  violation_at: string
  description: string
  amount: string
  reservation_id: string | null
  instructor_id: string | null
  paid_at: string | null
}

export interface VehicleHealth {
  vehicle_id: string
  name: string
  window_start: string
  window_end: string
  health_score: number | null
  deductions: { reason: string; points: number }[]
  missing_inputs: string[]
  distance_km: number | null
  fuel_cost: string
  maintenance_cost: string
  cost_per_km: string | null
}

export interface Breakdown {
  id: string
  vehicle_id: string
  reservation_id: string | null
  replacement_vehicle_id: string | null
  occurred_at: string
  location: string | null
  description: string
  resolved_at: string | null
}

export interface ImpactAlert {
  id: string
  vehicle_id: string
  occurred_at: string
  g_force: number
  is_simulated: boolean
  outcome: 'CONFIRMED' | 'FALSE_ALARM' | null
}

export interface Notification {
  id: string
  category: string
  severity: 'INFO' | 'WARNING' | 'CRITICAL'
  title: string
  body: string
  entity_type: string | null
  entity_id: string | null
  read_at: string | null
  acknowledged_at: string | null
  created_at: string
}

export interface Exam {
  id: string
  title: string
  duration_min: number
  pass_percent: number
  question_count: number
}

export interface Attempt {
  id: string
  expires_at: string
  questions: { id: string; question: string; topic: string; options: string[] }[]
}

export interface ExamResult {
  correct_answers: number
  total_questions: number
  percentage: number
  passed: boolean
  answers: {
    question_id: string
    question: string
    options: string[]
    chosen_option: number | null
    correct_option: number
    explanation: string | null
  }[]
}

export interface Rate {
  numerator: number
  denominator: number
  percent: string | null
}

export interface KpiReport {
  start_date: string
  end_date: string
  revenue: { collected: string; refunded: string; net_collected: string; outstanding: string }
  courses: { package_id: string; name: string; net_collected: string }[]
  vehicles: { vehicle_id: string; name: string; distance_km: number | null; running_cost: string; cost_per_km: string | null; breakdowns: number }[]
  first_try_pass_rate: Rate
  enquiry_conversion: Rate
}

export interface PayrollPeriod {
  id: string
  period_start: string
  period_end: string
  status: 'DRAFT' | 'APPROVED' | 'PAID'
  approved_at: string | null
  lines: { instructor_id: string; instructor_name: string; completed_sessions: number; teaching_hours: string; compensation: string }[]
  total_compensation: string
}

export interface AuditEvent {
  id: string
  actor_name: string | null
  action: string
  entity_type: string
  entity_id: string
  details: Record<string, unknown>
  created_at: string
}
