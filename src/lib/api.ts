import { del, download, get, getAll, patch, post, put } from '@/lib/http'
import { addDays, mondayOf, schoolDate, schoolTime } from '@/lib/time'
import type {
  Attempt, AuditEvent, Billing, Booking, Breakdown, DocumentType, Enrollment, Exam, ExamResult, Fine, FleetVehicle,
  FuelRecord, HistoryItem, ImpactAlert, Instructor, Invoice, KpiReport, Learner, LearnerDocument, LearnerRecord,
  LearnerStatus, Lesson, Maintenance, Notification, Package, Payment, PaymentMethod, PayrollPeriod, PickupMode,
  Progress, ProofPhase, Quota, Readiness, RtoCase, SessionUser, ShiftType, Slot, Vehicle, VehicleHealth, VehicleType,
} from '@/types/domain'

interface LearnerOut {
  id: string; user_id: string | null; full_name: string; phone: string; email: string | null; status: LearnerStatus; vehicle_pref: VehicleType | null
  wants_woman_instructor: boolean; pickup_location: string | null; has_learner_licence: boolean | null; created_at: string
}
interface PackageOut {
  id: string; code: string; name: string; vehicle_type: VehicleType | null; price: string; lesson_quota: number
  lesson_duration_min: number; simulator_quota: number; extra_lesson_rate: string | null
  includes_road_signs: boolean; includes_theory_classes: boolean; includes_home_pickup: boolean
  includes_licence_help: boolean; includes_govt_fee: boolean
}
interface FleetVehicleOut {
  id: string; name: string; vehicle_type: VehicleType; model: string; registration_number: string
  status: FleetVehicle['status']; insurance_due_date: string | null; puc_due_date: string | null
  service_due_date: string | null; odometer_km: number
}
interface InstructorOut {
  id: string; full_name: string; gender: Instructor['gender']; shift_type: ShiftType; weekly_off_days: number[]
}
interface ReservationOut {
  id: string; reservation_type: Booking['kind']; vehicle_id: string | null; instructor_id: string | null
  simulator_id: string | null; start_at: string; end_at: string; travel_buffer_min: number
  lesson: null | {
    id: string; learner_id: string; enrollment_id: string | null; lesson_type: Lesson['lessonType']
    status: Lesson['status']; pickup_mode: PickupMode; pickup_address: string | null
  }
}
export interface LearnerInput {
  full_name: string
  phone: string
  email: string | null
  vehicle_pref: VehicleType | null
  wants_woman_instructor: boolean
  pickup_location: string | null
  has_learner_licence: boolean | null
}

const toLearner = (row: LearnerOut): Learner => ({
  id: row.id, name: row.full_name, phone: row.phone, email: row.email, area: row.pickup_location ?? 'Not recorded', status: row.status,
  vehicle: row.vehicle_pref, wantsWomanInstructor: row.wants_woman_instructor, hasLicence: row.has_learner_licence,
  createdAt: schoolDate(row.created_at), hasLogin: row.user_id !== null,
})

const toPackage = (row: PackageOut): Package => ({
  id: row.id, slug: row.code.toLowerCase().replaceAll('_', '-'), name: row.name, price: Number(row.price),
  detail: `${row.lesson_quota} ${row.lesson_quota === 1 ? 'lesson' : 'lessons'} × ${row.lesson_duration_min} min`,
  vehicle: row.vehicle_type, lessonQuota: row.lesson_quota, durationMinutes: row.lesson_duration_min,
  simulatorQuota: row.simulator_quota, extraLessonRate: row.extra_lesson_rate === null ? null : Number(row.extra_lesson_rate),
  roadSigns: row.includes_road_signs, theoryClasses: row.includes_theory_classes, homePickup: row.includes_home_pickup,
  licenceHelp: row.includes_licence_help, governmentFee: row.includes_govt_fee,
})

const toBooking = (row: ReservationOut): Booking | Lesson => {
  const booking: Booking = {
    id: row.id, kind: row.reservation_type, vehicleId: row.vehicle_id, instructorId: row.instructor_id,
    simulatorId: row.simulator_id, startAt: row.start_at, endAt: row.end_at, date: schoolDate(row.start_at),
    startTime: schoolTime(row.start_at), bufferMinutes: row.travel_buffer_min,
    durationMinutes: Math.round((Date.parse(row.end_at) - Date.parse(row.start_at)) / 60_000),
  }
  return row.lesson
    ? {
        ...booking, kind: 'LESSON', lessonId: row.lesson.id, learnerId: row.lesson.learner_id,
        enrollmentId: row.lesson.enrollment_id, lessonType: row.lesson.lesson_type, status: row.lesson.status,
        pickupMode: row.lesson.pickup_mode, pickupAddress: row.lesson.pickup_address,
      }
    : booking
}

export const isLesson = (booking: Booking): booking is Lesson => 'lessonId' in booking

/** Courses on sale. Also works without signing in. */
const getPackages = async () => (await get<PackageOut[]>('/packages/public')).map(toPackage)
const getLearners = async () => (await getAll<LearnerOut>('/learners', 100)).map(toLearner)

async function withCourse(learner: Learner, packages: Package[]): Promise<LearnerRecord> {
  if (learner.status !== 'ENROLLED') return { ...learner, enrollment: null, course: null, quota: null, billing: null }
  const [enrollments, billing] = await Promise.all([
    get<Enrollment[]>(`/learners/${learner.id}/enrollments`),
    get<Billing>(`/learners/${learner.id}/billing`),
  ])
  const enrollment = enrollments.find((item) => item.status === 'ACTIVE') ?? enrollments.at(-1) ?? null
  return {
    ...learner, enrollment, billing,
    course: packages.find((item) => item.id === enrollment?.package_id) ?? null,
    quota: enrollment && await get<Quota>(`/enrollments/${enrollment.id}/quota`),
  }
}

/** Active bookings the user may see. The backend gives at most 31 days at a time. */
const getBookings = async (from: string, to: string) =>
  (await get<ReservationOut[]>('/reservations', { from_date: from, to_date: to })).map(toBooking)

export const api = {
  // Sign-in
  requestOtp: (phone: string) => post<unknown>('/auth/otp/request', { phone }),
  verifyOtp: (phone: string, code: string) => post<{ access_token: string; user: SessionUser }>('/auth/otp/verify', { phone, code }),

  // Learners
  getLearners,
  // shortcut: three requests per enrolled learner, add a summary endpoint when there are hundreds
  getLearnerRecords: async () => {
    const [learners, packages] = await Promise.all([getLearners(), getPackages()])
    return Promise.all(learners.map((learner) => withCourse(learner, packages)))
  },
  getLearnerRecord: async (id: string) => {
    const [learner, packages] = await Promise.all([get<LearnerOut>(`/learners/${id}`), getPackages()])
    return withCourse(toLearner(learner), packages)
  },
  /** From the public website, without signing in. */
  sendEnquiry: (body: Partial<LearnerInput>) => post<unknown>('/enquiries/public', body),
  createLearner: (body: LearnerInput) => post<LearnerOut>('/learners', body),
  updateLearner: (id: string, body: Partial<LearnerInput> & { status?: LearnerStatus }) => patch<LearnerOut>(`/learners/${id}`, body),
  createLogin: (id: string) => post<unknown>(`/learners/${id}/login`, {}),
  enroll: (learnerId: string, packageId: string) => post<Enrollment>(`/learners/${learnerId}/enrollments`, { package_id: packageId }),
  getPackages,
  getParentLinks: (learnerId: string) => get<{ id: string; consent_granted_by_learner: boolean }[]>(`/learners/${learnerId}/parents`),
  allowParent: (learnerId: string, linkId: string) => post<unknown>(`/learners/${learnerId}/parents/${linkId}/consent`),
  removeParent: (learnerId: string, linkId: string) => del(`/learners/${learnerId}/parents/${linkId}`),

  // Documents
  getDocuments: (learnerId: string) => get<LearnerDocument[]>(`/learners/${learnerId}/documents`),
  getDocumentUrl: (learnerId: string, documentId: string) => get<{ url: string }>(`/learners/${learnerId}/documents/${documentId}/url`),
  uploadDocument: async (learnerId: string, type: DocumentType, file: Blob) => {
    const { document, upload } = await post<{ document: LearnerDocument; upload: { url: string; headers: Record<string, string> } }>(
      `/learners/${learnerId}/documents`, { document_type: type, content_type: file.type, size_bytes: file.size },
    )
    const stored = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: file })
    if (!stored.ok) throw new Error('The file could not be stored. Please upload it again.')
    return document
  },
  verifyDocument: (documentId: string) => post<LearnerDocument>(`/documents/${documentId}/verify`),
  rejectDocument: (documentId: string, reason: string) => post<LearnerDocument>(`/documents/${documentId}/reject`, { reason }),
  signConsent: (learnerId: string, purpose: string, documentId: string) =>
    post<unknown>(`/learners/${learnerId}/signature`, { consent: true, purpose, document_id: documentId }),

  // Timetable
  getVehicles: async (): Promise<Vehicle[]> => (await get<FleetVehicleOut[]>('/vehicles'))
    .map((row) => ({ id: row.id, name: row.name, type: row.vehicle_type, model: row.model })),
  getInstructors: async (): Promise<Instructor[]> => (await get<InstructorOut[]>('/instructors'))
    .map((row) => ({ id: row.id, name: row.full_name, gender: row.gender, shiftType: row.shift_type, weeklyOffDays: row.weekly_off_days })),
  getSimulators: () => get<{ id: string; name: string }[]>('/simulators'),
  getBookings,
  getLessons: async (from: string, to: string) => (await getBookings(from, to)).filter(isLesson),
  /** This week and the three after it. */
  getUpcomingLessons: async () => {
    const monday = mondayOf(schoolDate())
    return (await getBookings(monday, addDays(monday, 27))).filter(isLesson)
  },
  getFreeSlots: (learnerId: string, query: {
    day: string; enrollment_id?: string | null; on_simulator?: boolean; vehicle_id?: string | null
    instructor_id?: string | null; wants_woman_instructor?: boolean; pickup_mode?: PickupMode
  }) => get<Slot[]>(`/learners/${learnerId}/free-slots`, query),
  bookLesson: (learnerId: string, body: {
    vehicle_id: string; instructor_id: string; start_at: string; enrollment_id: string | null
    pickup_mode: PickupMode; pickup_address?: string | null; extra?: boolean
  }) => post<ReservationOut>(`/learners/${learnerId}/lessons`, body),
  bookFiveLessons: (learnerId: string, body: {
    vehicle_id: string; instructor_id: string; start_at: string; enrollment_id: string
    pickup_mode: PickupMode; pickup_address?: string | null
  }) => post<ReservationOut[]>(`/learners/${learnerId}/lessons/recurring`, body),
  bookSimulator: (learnerId: string, body: { enrollment_id: string; simulator_id: string; start_at: string }) =>
    post<ReservationOut>(`/learners/${learnerId}/simulator-sessions`, body),
  bookRtoDuty: (learnerId: string, body: { enrollment_id: string; instructor_id: string; start_at: string; duration_min: number }) =>
    post<ReservationOut>(`/learners/${learnerId}/rto-duty`, body),
  blockResource: (body: {
    reservation_type: 'MAINTENANCE' | 'INSTRUCTOR_OFF'; vehicle_id?: string; instructor_id?: string; start_at: string; end_at: string
  }) => post<ReservationOut>('/reservations', body),
  reschedule: (bookingId: string, body: { start_at?: string; vehicle_id?: string; instructor_id?: string; simulator_id?: string }) =>
    patch<ReservationOut>(`/reservations/${bookingId}/reschedule`, body),
  getCancelPreview: (bookingId: string) => get<{ quota_deduction: number; message: string }>(`/reservations/${bookingId}/cancel-preview`),
  cancelBooking: (bookingId: string, reason: string, deductLesson = false) =>
    post<ReservationOut>(`/reservations/${bookingId}/cancel`, { reason, deduct_lesson: deductLesson }),
  /** Simulator sessions only: a lesson starts and ends with a proof. */
  setSimulatorStatus: (bookingId: string, step: 'start' | 'complete') => post<ReservationOut>(`/reservations/${bookingId}/${step}`),
  markAttendance: (bookingId: string, status: 'PRESENT' | 'ABSENT', reason: string | null = null) =>
    post<unknown>('/training/attendance', { booking_id: bookingId, status, reason }),
  setShift: (instructorId: string, shiftType: ShiftType, weeklyOffDays: number[]) =>
    post<unknown>(`/instructors/${instructorId}/shifts`, { shift_type: shiftType, weekly_off_days: weeklyOffDays }),
  getWaitlist: (learnerId: string) => get<{
    entries: { id: string; from_time: string; to_time: string }[]
    offers: { id: string; start_at: string; end_at: string; expires_at: string }[]
  }>(`/learners/${learnerId}/waitlist`),
  joinWaitlist: (learnerId: string, enrollmentId: string, from: string, to: string) =>
    post<unknown>(`/learners/${learnerId}/waitlist`, { enrollment_id: enrollmentId, from_time: from, to_time: to }),
  leaveWaitlist: (learnerId: string, entryId: string) => del(`/learners/${learnerId}/waitlist/${entryId}`),
  acceptOffer: (learnerId: string, offerId: string, pickupMode: PickupMode) =>
    post<ReservationOut>(`/learners/${learnerId}/waitlist/offers/${offerId}/accept`, undefined, { pickup_mode: pickupMode }),

  // Lesson proof, scorecard and progress
  getProofCode: (lessonId: string, phase: ProofPhase) => post<{ code: string; expires_at: string }>(`/lessons/${lessonId}/proofs/${phase}/code`),
  verifyProof: (lessonId: string, phase: ProofPhase, code: string, odometer: number | null) =>
    post<unknown>(`/lessons/${lessonId}/proofs/${phase}/verify`, { code, odometer_km: odometer }),
  excuseProof: (lessonId: string, phase: ProofPhase, reason: string) =>
    post<unknown>(`/lessons/${lessonId}/proofs/${phase}/exception`, { reason }),
  saveScorecard: (lessonId: string, body: { skill_ratings: Record<string, number>; public_note: string | null; internal_note: string | null }) =>
    put<unknown>(`/lessons/${lessonId}/scorecard`, body),
  getScorecards: (learnerId: string) => get<{
    lesson_id: string; start_at: string; skill_ratings: Record<string, number>; public_note: string | null; internal_note?: string | null
  }[]>(`/learners/${learnerId}/scorecards`),
  getProgress: (learnerId: string) => get<Progress>(`/learners/${learnerId}/progress`),
  getHistory: (learnerId: string) => get<HistoryItem[]>(`/learners/${learnerId}/training-history`),

  // Theory
  getExams: () => get<Exam[]>('/theory/exams'),
  startExam: (examId: string) => post<Attempt>(`/theory/exams/${examId}/start`),
  submitExam: (attemptId: string, answers: Record<string, number>) => post<ExamResult>(`/theory/attempts/${attemptId}/submit`, { answers }),
  getTheoryHistory: (learnerId: string) => get<{
    attempts: { attempt_id: string; correct_answers: number; total_questions: number; percentage: number; passed: boolean; attempted_at: string }[]
  }>(`/learners/${learnerId}/theory-history`),

  // Passport
  createPassport: (enrollmentId: string, days: number) =>
    post<{ id: string; token: string; expires_at: string }>(`/enrollments/${enrollmentId}/passports`, { consent: true, expires_in_days: days }),
  getPassports: (enrollmentId: string) => get<{ id: string; expires_at: string }[]>(`/enrollments/${enrollmentId}/passports`),
  revokePassport: (passportId: string) => post<void>(`/passports/${passportId}/revoke`),
  viewPassport: (token: string) => get<{
    learner_name: string; package_name: string; hours_driven: number; km_logged: number | null; simulator_hours: number
    mock_tests: { correct_answers: number; total_questions: number; passed: boolean; attempted_at: string }[]
    sign_off: { instructor_name: string; public_note: string | null; signed_at: string }; expires_at: string
  }>(`/passports/${encodeURIComponent(token)}`),
  signOffCourse: (enrollmentId: string, note: string | null) => post<unknown>(`/enrollments/${enrollmentId}/sign-off`, { public_note: note }),

  // RTO
  getRtoCases: (learnerId: string) => get<RtoCase[]>(`/learners/${learnerId}/rto-cases`),
  createRtoCase: (learnerId: string, enrollmentId: string) => post<RtoCase>(`/learners/${learnerId}/rto-cases`, { enrollment_id: enrollmentId }),
  setLicence: (learnerId: string, caseId: string, issueDate: string, expiryDate: string | null) =>
    put<RtoCase>(`/learners/${learnerId}/rto-cases/${caseId}/licence`, { issue_date: issueDate, expiry_date: expiryDate }),
  setPracticeCar: (learnerId: string, caseId: string, vehicleId: string) =>
    put<RtoCase>(`/learners/${learnerId}/rto-cases/${caseId}/practice-car`, { vehicle_id: vehicleId }),
  /** Works out the advisory score from the latest records and saves it. */
  scoreReadiness: (enrollmentId: string) => post<Readiness>(`/enrollments/${enrollmentId}/readiness`),
  setRtoResult: (learnerId: string, caseId: string, passed: boolean) =>
    post<RtoCase>(`/learners/${learnerId}/rto-cases/${caseId}/result`, { passed }),

  // Money. The key makes a repeated click or retry safe, so keep it until the form closes.
  recordPayment: (learnerId: string, body: { idempotency_key: string; enrollment_id: string; amount: number; method: PaymentMethod; reference: string | null }) =>
    post<Payment>(`/learners/${learnerId}/payments`, body),
  adjustPayment: (learnerId: string, paymentId: string, key: string, amount: number, reason: string) =>
    post<Payment>(`/learners/${learnerId}/payments/${paymentId}/adjustments`, { idempotency_key: key, amount, reason }),
  createInvoice: (learnerId: string, body: {
    idempotency_key: string; enrollment_id: string; kind: Invoice['kind']; school_fee_amount: number; govt_licence_fee_amount: number
  }) => post<Invoice>(`/learners/${learnerId}/invoices`, body),

  // Fleet
  getFleet: async (): Promise<FleetVehicle[]> => {
    const rows: FleetVehicleOut[] = []
    for (let page = 1; ; page += 1) {
      const items = await get<FleetVehicleOut[]>('/fleet/vehicles', { page, page_size: 100 })
      rows.push(...items)
      if (items.length < 100) break
    }
    return rows.map((row) => ({
      id: row.id, name: row.name, type: row.vehicle_type, model: row.model, registration: row.registration_number, status: row.status,
      insuranceDue: row.insurance_due_date, pucDue: row.puc_due_date, serviceDue: row.service_due_date, odometer: row.odometer_km,
    }))
  },
  getMaintenance: () => get<Maintenance[]>('/fleet/maintenance'),
  addMaintenance: (body: { vehicle_id: string; service_date: string; description: string; odometer_km: number; cost: number }) =>
    post<Maintenance>('/fleet/maintenance', body),
  getFuelRecords: () => get<FuelRecord[]>('/fleet/fuel-records'),
  addFuelRecord: (body: { vehicle_id: string; filled_at: string; litres: number; cost: number; odometer_km: number }) =>
    post<FuelRecord>('/fleet/fuel-records', body),
  getFines: () => getAll<Fine>('/fleet/fines', 200),
  addFine: (body: { vehicle_id: string; challan_number: string; violation_at: string; description: string; amount: number }) =>
    post<Fine>('/fleet/fines', body),
  getVehicleHealth: () => get<VehicleHealth[]>('/fleet/health'),
  getBreakdowns: () => get<Breakdown[]>('/breakdowns'),
  reportBreakdown: (body: { vehicle_id: string; description: string; location: string | null }) => post<unknown>('/breakdowns', body),
  resolveBreakdown: (id: string) => post<unknown>(`/breakdowns/${id}/resolve`),
  getImpactAlerts: () => get<ImpactAlert[]>('/impact-alerts'),
  reviewImpact: (id: string, outcome: 'CONFIRMED' | 'FALSE_ALARM') => post<unknown>(`/impact-alerts/${id}/review`, { outcome }),

  // Owner
  getKpis: (start: string, end: string) =>
    get<Record<'selected' | 'today' | 'this_week' | 'this_month', KpiReport>>('/owner/kpis', { start_date: start, end_date: end }),
  getDailyCollections: async (start: string, end: string) =>
    (await get<{ revenue_trend: { period: string; amount: string }[] }>('/analytics/financial', { start_date: start, end_date: end, grouping: 'day' })).revenue_trend,
  exportKpis: (format: 'csv' | 'pdf', start: string, end: string) =>
    download('/owner/kpis/export', { format, start_date: start, end_date: end }),
  getPayrollPeriods: () => getAll<PayrollPeriod>('/payroll/periods', 100),
  createPayrollPeriod: (start: string, end: string) => post<PayrollPeriod>('/payroll/periods', { period_start: start, period_end: end }),
  generatePayroll: (periodId: string) => post<unknown>(`/payroll/periods/${periodId}/generate`),
  approvePayroll: (periodId: string) => post<PayrollPeriod>(`/payroll/${periodId}/approve`),
  getAuditEvents: (offset: number, limit: number) => get<{ items: AuditEvent[]; total: number }>('/audit-events', { offset, limit }),

  // Notifications
  getNotifications: () => get<Notification[]>('/notifications', { limit: 50 }),
  readNotification: (id: string) => post<Notification>(`/notifications/${id}/read`),
  readAllNotifications: () => patch<unknown>('/notifications/read-all'),
  acknowledgeNotification: (id: string) => post<Notification>(`/notifications/${id}/acknowledge`),
}
