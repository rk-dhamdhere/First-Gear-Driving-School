import { coursePackages } from '@/config/coursePackages'
import type {
  LearnerStatus,
  MockEnquiry,
  MockInstructor,
  MockLearner,
  MockLearnerLicenceDate,
  MockLesson,
  MockPackage,
  MockPayment,
  MockVehicle,
} from './types'

const learnerNames = [
  'Aarav Kulkarni', 'Ananya Deshmukh', 'Vihaan Joshi', 'Ira Patil', 'Aditya Shinde',
  'Saanvi Pawar', 'Arjun Jadhav', 'Myra Kulkarni', 'Reyansh More', 'Aadhya Chavan',
  'Kabir Bhosale', 'Anvi Gaikwad', 'Atharv Khot', 'Kiara Sawant', 'Rudra Gokhale',
  'Mira Apte', 'Ishaan Phadke', 'Sara Nair', 'Advait Mehta', 'Riya Kulkarni',
  'Omkar Desai', 'Tanvi Joshi', 'Neel Shah', 'Ishita Patil', 'Yash Kamat',
  'Shreya Bendre', 'Samar Kulkarni', 'Diya Sane', 'Kunal Kadam', 'Aarya Gupte',
  'Pranav Dhumal', 'Mahi Naik', 'Siddharth Bapat', 'Nisha Menon', 'Devendra Pawar',
  'Rhea Nene', 'Parth Wagh', 'Suhani Vaidya', 'Manav Borkar', 'Pooja Kulkarni',
]

const puneAreas = [
  'Kothrud', 'Baner', 'Wakad', 'Aundh', 'Viman Nagar',
  'Kharadi', 'Hadapsar', 'Karve Nagar', 'Pimple Saudagar', 'Koregaon Park',
]

const packageList: MockPackage[] = [
  ...coursePackages.fresher,
  ...coursePackages.refresher,
].map((course) => ({
  id: course.slug,
  name: course.name,
  price: Number(course.price.replace(/[^\d]/g, '')),
  priceLabel: course.price,
  detail: course.detail,
  vehicle: course.vehicle,
  lateCancellationConsumesQuota: course.lateCancellationConsumesQuota,
  noShowConsumesQuota: course.noShowConsumesQuota,
}))

const learnerStatusForIndex = (index: number): LearnerStatus => {
  if (index < 10) return 'ENQUIRY'
  if (index < 16) return 'TRIAL'
  if (index < 34) return 'ENROLLED'
  return 'COLD'
}

function localDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateOffset(days: number) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function currentWeekDates() {
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    return localDate(date)
  })
}

export const mockPackages = packageList

export const mockLearners: MockLearner[] = learnerNames.map((name, index) => {
  const status = learnerStatusForIndex(index)
  const packageId = packageList[index % packageList.length].id
  const hasLicenceDate = (status === 'TRIAL' || status === 'ENROLLED') && index % 2 === 0

  return {
    id: `learner-${String(index + 1).padStart(3, '0')}`,
    name,
    age: index === 16 ? 17 : 18 + (index % 35),
    area: puneAreas[index % puneAreas.length],
    status,
    packageId,
    createdAt: dateOffset(-((index * 3) % 90)),
    learnerLicenceDate: hasLicenceDate ? dateOffset((index % 15) - 5) : null,
  }
})

const carModels = [
  'Maruti Swift', 'Hyundai Grand i10', 'Maruti WagonR', 'Tata Tiago',
  'Hyundai i20', 'Maruti Baleno', 'Tata Punch', 'Honda Amaze',
  'Maruti Dzire', 'Hyundai Aura', 'Tata Altroz', 'Maruti Celerio',
]

export const mockVehicles: MockVehicle[] = [
  ...carModels.map((model, index) => ({
    id: `car-${String(index + 1).padStart(2, '0')}`,
    type: 'CAR' as const,
    model,
    registration: `MH12 FG ${String(2101 + index)}`,
    area: puneAreas[index % puneAreas.length],
    status: (index % 9 === 0 ? 'MAINTENANCE' : index % 3 === 0 ? 'ON_LESSON' : 'AVAILABLE') as MockVehicle['status'],
  })),
  ...['Honda Activa 6G', 'TVS Jupiter', 'Suzuki Access 125', 'Honda Dio', 'TVS Ntorq', 'Hero Pleasure+']
    .map((model, index) => ({
      id: `scooter-${String(index + 1).padStart(2, '0')}`,
      type: 'SCOOTER' as const,
      model,
      registration: `MH12 FG ${String(3101 + index)}`,
      area: puneAreas[(index + 2) % puneAreas.length],
      status: (index % 5 === 0 ? 'ON_LESSON' : 'AVAILABLE') as MockVehicle['status'],
    })),
]

const instructorNames = [
  'Sanjay Pawar', 'Meena Kulkarni', 'Rohit Shinde', 'Asha Jadhav', 'Nitin Deshmukh',
  'Pallavi More', 'Vikram Bhosale', 'Snehal Joshi', 'Prakash Gaikwad', 'Neha Apte',
]

export const mockInstructors: MockInstructor[] = instructorNames.map((name, index) => ({
  id: `instructor-${String(index + 1).padStart(2, '0')}`,
  name,
  area: puneAreas[(index * 2) % puneAreas.length],
  status: index % 5 === 0 ? 'OFF_DUTY' : index % 3 === 0 ? 'ON_LESSON' : 'AVAILABLE',
  gender: [1, 3, 5, 7, 9].includes(index) ? 'WOMAN' : 'MAN',
}))

const weekDates = currentWeekDates()
const lessonTimes = ['08:00', '10:00', '14:00']

export const mockLessons: MockLesson[] = weekDates.flatMap((date, dayIndex) =>
  lessonTimes.map((startTime, timeIndex) => {
    const sequence = dayIndex * lessonTimes.length + timeIndex
    const learner = mockLearners[10 + (sequence % 24)]
    const packageInfo = packageList.find((item) => item.id === learner.packageId)
    const vehicle = packageInfo?.vehicle === 'bike'
      ? mockVehicles[12 + (sequence % 6)]
      : mockVehicles[sequence % 12]
    const today = localDate(new Date())
    const status = date < today
      ? 'COMPLETED'
      : date > today
        ? 'BOOKED'
        : timeIndex === 0
          ? 'COMPLETED'
          : 'BOOKED'

    return {
      id: `lesson-${String(sequence + 1).padStart(3, '0')}`,
      learnerId: learner.id,
      instructorId: `instructor-${String((sequence % 10) + 1).padStart(2, '0')}`,
      vehicleId: vehicle.id,
      date,
      startTime,
      durationMinutes: packageInfo?.vehicle === 'bike' ? 30 : 45,
      status,
    }
  }),
)

const enrolledLearners = mockLearners.filter((learner) => learner.status === 'ENROLLED')

export const mockPayments: MockPayment[] = enrolledLearners.map((learner, index) => {
  const course = packageList.find((item) => item.id === learner.packageId)
  const isPartial = index % 5 === 0
  const status = index % 7 === 0 ? 'OVERDUE' : index % 4 === 0 ? 'PENDING' : 'PAID'

  return {
    id: `payment-${String(index + 1).padStart(3, '0')}`,
    learnerId: learner.id,
    amount: isPartial ? Math.round((course?.price ?? 0) / 2) : course?.price ?? 0,
    method: (['UPI', 'CASH', 'BANK_TRANSFER'] as const)[index % 3],
    date: dateOffset(-(index % 24)),
    status,
  }
})

export const mockLearnerLicenceDates: MockLearnerLicenceDate[] = mockLearners
  .filter((learner): learner is MockLearner & { learnerLicenceDate: string } =>
    learner.learnerLicenceDate !== null,
  )
  .map((learner, index) => ({
    learnerId: learner.id,
    learnerName: learner.name,
    area: learner.area,
    date: learner.learnerLicenceDate,
    status: index % 3 === 0 ? 'BOOKED' : index % 3 === 1 ? 'PENDING' : 'COMPLETED',
  }))

export const mockEnquiries: MockEnquiry[] = mockLearners
  .filter((learner) => learner.status === 'ENQUIRY')
  .map((learner, index) => ({
    id: `enquiry-${String(index + 1).padStart(3, '0')}`,
    learnerId: learner.id,
    learnerName: learner.name,
    area: learner.area,
    packageId: learner.packageId,
    source: index < 5 ? 'website' : index < 8 ? 'phone' : 'walk-in',
    receivedAt: dateOffset(-(index % 12)),
  }))
