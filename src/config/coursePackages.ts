import { site } from '@/content/site'

export type CourseCategory = 'beginner' | 'refresher'
export type CourseVehicle = 'bike' | 'car'
export type CourseConfidence = 'new' | 'some-experience' | 'returning'
export type CourseGoal = 'licence' | 'confidence' | 'skills'

export interface CoursePackage {
  slug: string
  code: string
  name: string
  category: CourseCategory
  vehicle: CourseVehicle
  detail: string
  durationLabel?: string
  hours?: string
  unit?: string
  lessonCount?: number
  lessonDurationMinutes?: number
  priceAmount: number
  homePickupAvailable: boolean
  simulatorSessions?: number
  syllabusChapterSlugs: string[]
  lateCancellationConsumesQuota: boolean
  noShowConsumesQuota: boolean
  subtitle: string
  description: string
  price: string
  confidenceLevels: CourseConfidence[]
  goals: CourseGoal[]
  inclusions: string[]
  faqs: { question: string; answer: string }[]
}

function publicCourseCopy(slug: keyof typeof site.courseCatalog) {
  const copy = site.courseCatalog[slug]
  return {
    ...copy,
    inclusions: [...copy.inclusions],
    faqs: [...copy.faqs],
  }
}

export const coursePackages: { fresher: CoursePackage[]; refresher: CoursePackage[] } = {
  fresher: [
    {
      ...publicCourseCopy('two-wheeler'),
      slug: 'two-wheeler',
      code: 'BC 01',
      category: 'beginner',
      vehicle: 'bike',
      durationLabel: '5 hours',
      lessonCount: 10,
      lessonDurationMinutes: 30,
      priceAmount: 3500,
      homePickupAvailable: true,
      syllabusChapterSlugs: ['first-drive', 'stability', 'city', 'intersections-roundabouts', 'highway', 'advanced'],
      lateCancellationConsumesQuota: false,
      noShowConsumesQuota: true,
      price: '₹3,500',
      confidenceLevels: ['new', 'some-experience'],
      goals: ['licence', 'confidence', 'skills'],
    },
    {
      ...publicCourseCopy('car-learner'),
      slug: 'car-learner',
      code: 'BC 02',
      category: 'beginner',
      vehicle: 'car',
      durationLabel: '15 hours',
      lessonCount: 20,
      lessonDurationMinutes: 45,
      priceAmount: 7500,
      homePickupAvailable: true,
      simulatorSessions: 4,
      syllabusChapterSlugs: [
        'basic-track',
        'first-drive',
        'hill-climb',
        'stability',
        'reverse-h-track',
        'parking',
        'city',
        'intersections-roundabouts',
        'highway',
        'advanced',
      ],
      lateCancellationConsumesQuota: true,
      noShowConsumesQuota: true,
      price: '₹7,500',
      confidenceLevels: ['new', 'some-experience'],
      goals: ['licence', 'confidence', 'skills'],
    },
    {
      ...publicCourseCopy('car-licence'),
      slug: 'car-licence',
      code: 'BC 03',
      category: 'beginner',
      vehicle: 'car',
      priceAmount: 10500,
      homePickupAvailable: true,
      simulatorSessions: 4,
      syllabusChapterSlugs: [
        'basic-track',
        'first-drive',
        'hill-climb',
        'stability',
        'reverse-h-track',
        'parking',
        'city',
        'intersections-roundabouts',
        'highway',
        'advanced',
      ],
      lateCancellationConsumesQuota: true,
      noShowConsumesQuota: true,
      price: '₹10,500',
      confidenceLevels: ['new', 'some-experience'],
      goals: ['licence'],
    },
  ],
  refresher: [
    {
      ...publicCourseCopy('refresher'),
      slug: 'refresher',
      code: 'RC 01',
      category: 'refresher',
      vehicle: 'car',
      durationLabel: '1 hour',
      hours: '1',
      unit: 'hr',
      lessonCount: 1,
      lessonDurationMinutes: 60,
      priceAmount: 700,
      homePickupAvailable: true,
      syllabusChapterSlugs: ['first-drive', 'stability', 'city', 'intersections-roundabouts', 'highway', 'advanced'],
      lateCancellationConsumesQuota: false,
      noShowConsumesQuota: true,
      price: '₹700',
      confidenceLevels: ['some-experience', 'returning'],
      goals: ['confidence', 'skills'],
    },
  ],
}
