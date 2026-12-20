/** Marketing text only. Prices, lessons and inclusions come from the packages in the database. */
export interface CourseCopy {
  /** The package code in the database, in lower case with dashes. */
  slug: string
  code: string
  category: 'beginner' | 'refresher'
  vehicle: 'bike' | 'car'
  subtitle: string
  description: string
  confidenceLevels: ('new' | 'some-experience' | 'returning')[]
  goals: ('licence' | 'confidence' | 'skills')[]
  faqs: { question: string; answer: string }[]
}

export const courseCopy: CourseCopy[] = [
  {
    slug: 'two-wheeler',
    code: 'BC 01',
    category: 'beginner',
    vehicle: 'bike',
    subtitle: 'Build steady riding basics and road awareness.',
    description: 'Build balance and road awareness with focused, one-to-one riding practice.',
    confidenceLevels: ['new', 'some-experience'],
    goals: ['licence', 'confidence', 'skills'],
    faqs: [
      {
        question: 'Can I choose lesson times?',
        answer: 'Available lesson times can be discussed with the FirstGear team before enrolment.',
      },
    ],
  },
  {
    slug: 'car-learner',
    code: 'BC 02',
    category: 'beginner',
    vehicle: 'car',
    subtitle: 'Start from the basics and build road confidence.',
    description: 'Start with the basics and grow steady behind the wheel, one lesson at a time.',
    confidenceLevels: ['new', 'some-experience'],
    goals: ['licence', 'confidence', 'skills'],
    faqs: [
      {
        question: 'Do I need prior driving experience?',
        answer: 'No. The course is designed to start with the basics and build skills step by step.',
      },
    ],
  },
  {
    slug: 'car-licence',
    code: 'BC 03',
    category: 'beginner',
    vehicle: 'car',
    subtitle: 'Get guidance from your first lesson through the licence journey.',
    description: 'Learn to drive with guidance from your first lesson through the licence journey.',
    confidenceLevels: ['new', 'some-experience'],
    goals: ['licence'],
    faqs: [
      {
        question: 'Does the package include licence support?',
        answer: 'This package is designed to provide guidance through the licence journey. Ask the team about the details that apply to you.',
      },
    ],
  },
  {
    slug: 'refresher',
    code: 'RC 01',
    category: 'refresher',
    vehicle: 'car',
    subtitle: 'A focused session to polish your real-road confidence.',
    description: 'Polish your skills and feel more at ease on the road with a focused drive.',
    confidenceLevels: ['some-experience', 'returning'],
    goals: ['confidence', 'skills'],
    faqs: [
      {
        question: 'Can I focus on a particular skill?',
        answer: 'You can discuss the skills you would like to practise with your instructor.',
      },
    ],
  },
]
