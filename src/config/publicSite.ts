const googleReviewSummary = { rating: '4.7', count: 225 } as const

const reviewPlaceholders = [
  {
    id: 'review-placeholder-1',
    author: 'Reviewer name to be added',
    excerpt: 'Add an approved FirstGear review excerpt here.',
  },
  {
    id: 'review-placeholder-2',
    author: 'Reviewer name to be added',
    excerpt: 'Add an approved FirstGear review about lesson experience here.',
  },
  {
    id: 'review-placeholder-3',
    author: 'Reviewer name to be added',
    excerpt: 'Add an approved FirstGear review about instructor support here.',
  },
  {
    id: 'review-placeholder-4',
    author: 'Reviewer name to be added',
    excerpt: 'Add an approved FirstGear review about learning progress here.',
  },
] as const

export const publicSite = {
  brand: {
    name: 'FirstGear',
    tagline: 'Good habits start here. Patient driving lessons, built around you.',
    copyright: 'FirstGear Driving School',
    copyrightYear: 2026,
  },
  offer: {
    enabled: true,
    label: 'Seasonal offer',
    message: 'Extra road practice, on us',
    endLabel: 'ENDS 31 DEC',
    href: '/courses',
    action: 'Explore courses',
    freeSessionLabel: '+1 free session',
    homeBanner: {
      enabled: true,
      description: 'Take a little extra time to practise, ask questions and build confidence.',
      secondaryAction: 'Enrol now',
      secondaryHref: '/enrol',
    },
  },
  courses: [
    {
      title: 'Two-Wheeler',
      description: 'Learn balance, control, and safe riding.',
      slug: 'two-wheeler',
    },
    {
      title: 'Car Learner',
      description: 'Start from the basics with patient coaching.',
      slug: 'car-learner',
    },
    {
      title: 'Car + Licence',
      description: 'Practice and support through your licence journey.',
      slug: 'car-licence',
    },
    {
      title: 'Refresher',
      description: 'Build confidence again, one drive at a time.',
      slug: 'refresher',
    },
  ],
  homeStats: [
    { value: '4,000+', label: 'LEARNERS TRAINED' },
    { value: googleReviewSummary.rating, label: 'AVERAGE RATING' },
    { value: '12', label: 'SERVICE AREAS' },
  ],
  reviews: {
    summary: googleReviewSummary,
    entries: reviewPlaceholders,
  },
  appLinks: {
    appStoreHref: '',
    googlePlayHref: '',
  },
  companyLinks: [
    { label: 'About FirstGear', href: '/about' },
    { label: 'Contact', href: '/contact' },
    { label: 'FAQs', href: '/faq' },
    { label: 'Learner reviews', href: '/reviews' },
  ],
  legalLinks: [
    { label: 'Privacy policy', href: '/privacy' },
    { label: 'Terms of service', href: '/terms' },
    { label: 'Cancellation policy', href: '/cancellation' },
  ],
  contact: {
    phoneDisplay: 'Add FirstGear phone number',
    phoneHref: '',
    whatsappHref: '',
    formHref: '/contact',
  },
  socials: [
    { label: 'Instagram', href: '' },
    { label: 'Facebook', href: '' },
    { label: 'YouTube', href: '' },
    { label: 'LinkedIn', href: '' },
  ],
} as const
