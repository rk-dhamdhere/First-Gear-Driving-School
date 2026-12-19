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
  durationLabel: string
  hours?: string
  unit?: string
  lessonCount?: number
  lessonDurationMinutes?: number
  lateCancellationConsumesQuota: boolean
  noShowConsumesQuota: boolean
  subtitle: string
  description: string
  price: string
  confidenceLevels: CourseConfidence[]
  goals: CourseGoal[]
  inclusions: string[]
  simulatorDetails: string
  faqs: { question: string; answer: string }[]
}

const simulatorDetails =
  'Simulator availability and session details can be confirmed with your instructor before enrolment.'

export const coursePackages: { fresher: CoursePackage[]; refresher: CoursePackage[] } = {
  fresher: [
    {
      slug: 'two-wheeler',
      code: 'BC 01',
      name: 'Two-Wheeler',
      category: 'beginner',
      vehicle: 'bike',
      detail: '5 hours · 10 lessons × 30 min',
      durationLabel: '5 hours',
      lessonCount: 10,
      lessonDurationMinutes: 30,
      lateCancellationConsumesQuota: false,
      noShowConsumesQuota: true,
      subtitle: 'Build steady riding basics and road awareness.',
      description: 'Build balance and road awareness with focused, one-to-one riding practice.',
      price: '₹3,500',
      confidenceLevels: ['new', 'some-experience'],
      goals: ['licence', 'confidence', 'skills'],
      inclusions: ['10 lessons of 30 minutes each', 'Focused one-to-one riding practice'],
      simulatorDetails,
      faqs: [
        {
          question: 'How long is each lesson?',
          answer: 'This package includes 10 lessons, with each lesson lasting 30 minutes.',
        },
        {
          question: 'Can I choose lesson times?',
          answer: 'Available lesson times can be discussed with the FirstGear team before enrolment.',
        },
      ],
    },
    {
      slug: 'car-learner',
      code: 'BC 02',
      name: 'Car Learner',
      category: 'beginner',
      vehicle: 'car',
      detail: '15 hours · 20 lessons × 45 min',
      durationLabel: '15 hours',
      lessonCount: 20,
      lessonDurationMinutes: 45,
      lateCancellationConsumesQuota: true,
      noShowConsumesQuota: true,
      subtitle: 'Start from the basics and build road confidence.',
      description: 'Start with the basics and grow steady behind the wheel, one lesson at a time.',
      price: '₹7,500',
      confidenceLevels: ['new', 'some-experience'],
      goals: ['licence', 'confidence', 'skills'],
      inclusions: ['20 lessons of 45 minutes each', 'One-to-one car driving practice'],
      simulatorDetails,
      faqs: [
        {
          question: 'How long is each lesson?',
          answer: 'This package includes 20 lessons, with each lesson lasting 45 minutes.',
        },
        {
          question: 'Do I need prior driving experience?',
          answer: 'No. The course is designed to start with the basics and build skills step by step.',
        },
      ],
    },
    {
      slug: 'car-licence',
      code: 'BC 03',
      name: 'Car + Licence',
      category: 'beginner',
      vehicle: 'car',
      detail: 'Complete pathway · flexible lesson hours',
      durationLabel: 'Flexible hours',
      lateCancellationConsumesQuota: true,
      noShowConsumesQuota: true,
      subtitle: 'Get guidance from your first lesson through the licence journey.',
      description: 'Learn to drive with guidance from your first lesson through the licence journey.',
      price: '₹10,500',
      confidenceLevels: ['new', 'some-experience'],
      goals: ['licence'],
      inclusions: ['Driving lessons for your learning goals', 'Guidance through the licence journey'],
      simulatorDetails,
      faqs: [
        {
          question: 'How many lesson hours are included?',
          answer: 'The lesson plan and hours for this package can be confirmed with your instructor before enrolment.',
        },
        {
          question: 'Does the package include licence support?',
          answer: 'This package is designed to provide guidance through the licence journey. Ask the team about the details that apply to you.',
        },
      ],
    },
  ],
  refresher: [
    {
      slug: 'refresher',
      code: 'RC 01',
      name: 'Refresher',
      category: 'refresher',
      vehicle: 'car',
      detail: '1 hour · one-to-one lesson',
      durationLabel: '1 hour',
      hours: '1',
      unit: 'hr',
      lessonCount: 1,
      lessonDurationMinutes: 60,
      lateCancellationConsumesQuota: false,
      noShowConsumesQuota: true,
      subtitle: 'A focused hour to polish your real-road confidence.',
      description: 'Polish your skills and feel more at ease on the road with a focused drive.',
      price: '₹700',
      confidenceLevels: ['some-experience', 'returning'],
      goals: ['confidence', 'skills'],
      inclusions: ['One 60-minute driving lesson', 'Focused practice around your goals'],
      simulatorDetails,
      faqs: [
        {
          question: 'How long is the refresher lesson?',
          answer: 'The package includes one one-hour driving lesson.',
        },
        {
          question: 'Can I focus on a particular skill?',
          answer: 'You can discuss the skills you would like to practise with your instructor.',
        },
      ],
    },
  ],
}
