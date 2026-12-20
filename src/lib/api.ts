import {
  mockEnquiries,
  mockInstructors,
  mockLearnerLicenceDates,
  mockLearners,
  mockLessons,
  mockPackages,
  mockPayments,
  mockVehicles,
} from '@/mocks/data'
import type { DemoRole } from './roles'
import type {
  MockEnquiry,
  MockInstructor,
  MockLearner,
  MockLearnerLicenceDate,
  MockLesson,
  MockPackage,
  MockPayment,
  MockVehicle,
} from '@/mocks/types'

export interface OverviewMetric {
  label: string
  value: number
  detail: string
}

export interface CreateLearnerInput {
  name: string
  phone: string
  area: string
  packageId: string
  licenceStatus: NonNullable<MockLearner['licenceStatus']>
  pickupTime: string
  pickupLocation: string
  womanInstructor: boolean
  trialDate?: string
  trialTime?: string
}

function mockResponse<T>(data: T): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(data), 80)
  })
}

function localDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getOverview(role: DemoRole): OverviewMetric[] {
  const paymentsDue = mockPayments.filter((payment) => payment.status !== 'PAID').length
  const upcomingLessons = mockLessons.filter((lesson) => lesson.status === 'BOOKED').length

  switch (role) {
    case 'officer':
      return [
        { label: 'New enquiries', value: mockEnquiries.length, detail: 'Across all sources' },
        { label: 'Learners', value: mockLearners.length, detail: 'In the mock register' },
        { label: 'Lessons this week', value: mockLessons.length, detail: 'Current Monday–Sunday' },
        { label: 'LL dates', value: mockLearnerLicenceDates.length, detail: 'Booked and planned' },
      ]
    case 'owner':
      return [
        { label: 'Cars', value: mockVehicles.filter((vehicle) => vehicle.type === 'CAR').length, detail: 'In the training fleet' },
        { label: 'Scooters', value: mockVehicles.filter((vehicle) => vehicle.type === 'SCOOTER').length, detail: 'In the training fleet' },
        { label: 'Instructors', value: mockInstructors.length, detail: 'Across Pune areas' },
        { label: 'Payments to follow up', value: paymentsDue, detail: 'Pending or overdue' },
      ]
    case 'instructor':
      return [
        { label: 'Lessons this week', value: mockLessons.length, detail: 'Across the instructor team' },
        { label: 'Learners in practice', value: new Set(mockLessons.map((lesson) => lesson.learnerId)).size, detail: 'Scheduled this week' },
        { label: 'Available vehicles', value: mockVehicles.filter((vehicle) => vehicle.status === 'AVAILABLE').length, detail: 'Cars and scooters' },
      ]
    case 'learner':
      return [
        { label: 'Upcoming lessons', value: upcomingLessons, detail: 'Across this week’s schedule' },
        { label: 'Practice chapters', value: 10, detail: 'In the FirstGear syllabus' },
        { label: 'Course options', value: mockPackages.length, detail: 'Choose a path that fits' },
      ]
  }
}

export const api = {
  getLearners: (): Promise<MockLearner[]> => mockResponse([...mockLearners]),
  getPackages: (): Promise<MockPackage[]> => mockResponse(mockPackages),
  getVehicles: (): Promise<MockVehicle[]> => mockResponse(mockVehicles),
  getInstructors: (): Promise<MockInstructor[]> => mockResponse(mockInstructors),
  getCurrentWeekLessons: (): Promise<MockLesson[]> => mockResponse(mockLessons),
  getPayments: (): Promise<MockPayment[]> => mockResponse(mockPayments),
  getLearnerLicenceDates: (): Promise<MockLearnerLicenceDate[]> => mockResponse(mockLearnerLicenceDates),
  getEnquiries: (): Promise<MockEnquiry[]> => mockResponse([...mockEnquiries]),
  createLearner: (input: CreateLearnerInput): Promise<MockLearner> => {
    const digits = input.phone.replace(/\D/g, '').slice(-10)
    if (digits.length !== 10) return Promise.reject(new Error('Enter a valid 10-digit phone number.'))
    if (mockLearners.some((learner, index) =>
      (learner.phone?.replace(/\D/g, '').slice(-10) ?? String(9000010000 + index)) === digits,
    )) {
      return Promise.reject(new Error('A learner record already exists for this phone number.'))
    }

    const id = `learner-public-${Date.now().toString(36)}`
    const learner: MockLearner = {
      id,
      name: input.name.trim(),
      age: 18,
      area: input.pickupLocation.trim(),
      status: input.trialDate && input.trialTime ? 'TRIAL' : 'ENQUIRY',
      packageId: input.packageId,
      createdAt: localDate(new Date()),
      learnerLicenceDate: null,
      phone: digits,
      licenceStatus: input.licenceStatus,
      pickupTime: input.pickupTime,
      pickupLocation: input.pickupLocation.trim(),
      womanInstructor: input.womanInstructor,
      source: 'website',
      trialDate: input.trialDate,
      trialTime: input.trialTime,
    }
    mockLearners.push(learner)
    mockEnquiries.push({
      id: `enquiry-${id}`,
      learnerId: id,
      learnerName: learner.name,
      area: learner.area,
      packageId: learner.packageId,
      source: 'website',
      receivedAt: learner.createdAt,
    })
    return mockResponse(learner)
  },
  getRoleOverview: (role: DemoRole): Promise<OverviewMetric[]> => mockResponse(getOverview(role)),
  getToday: (): Promise<string> => mockResponse(localDate(new Date())),
}
