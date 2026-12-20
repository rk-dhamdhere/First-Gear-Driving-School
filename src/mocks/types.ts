export type LearnerStatus = 'ENQUIRY' | 'TRIAL' | 'ENROLLED' | 'COLD'
export type VehicleType = 'CAR' | 'SCOOTER'
export type LessonStatus = 'BOOKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW'
export type PaymentStatus = 'PAID' | 'PENDING' | 'OVERDUE'

export interface MockLearner {
  id: string
  name: string
  age: number
  area: string
  status: LearnerStatus
  packageId: string
  createdAt: string
  learnerLicenceDate: string | null
  phone?: string
  licenceStatus?: 'Have LL' | 'Applied' | 'No LL'
  pickupTime?: string
  pickupLocation?: string
  womanInstructor?: boolean
  source?: 'website' | 'phone' | 'walk-in' | 'whatsapp'
  trialDate?: string
  trialTime?: string
}

export interface MockPackage {
  id: string
  name: string
  price: number
  priceLabel: string
  detail: string
  vehicle: 'car' | 'bike'
  lateCancellationConsumesQuota: boolean
  noShowConsumesQuota: boolean
}

export interface MockVehicle {
  id: string
  type: VehicleType
  model: string
  registration: string
  area: string
  status: 'AVAILABLE' | 'ON_LESSON' | 'MAINTENANCE'
}

export interface MockInstructor {
  id: string
  name: string
  area: string
  status: 'AVAILABLE' | 'ON_LESSON' | 'OFF_DUTY'
  gender: 'WOMAN' | 'MAN'
}

export interface MockLesson {
  id: string
  learnerId: string
  instructorId: string
  vehicleId: string
  date: string
  startTime: string
  durationMinutes: number
  status: LessonStatus
}

export interface MockPayment {
  id: string
  learnerId: string
  amount: number
  method: 'UPI' | 'CASH' | 'BANK_TRANSFER'
  date: string
  status: PaymentStatus
}

export interface MockLearnerLicenceDate {
  learnerId: string
  learnerName: string
  area: string
  date: string
  status: 'BOOKED' | 'PENDING' | 'COMPLETED'
}

export interface MockEnquiry {
  id: string
  learnerId: string
  learnerName: string
  area: string
  packageId: string
  source: 'website' | 'phone' | 'walk-in'
  receivedAt: string
}
