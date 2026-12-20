import { useQuery } from '@tanstack/react-query'
import { courseCopy, type CourseCopy } from '@/config/coursePackages'
import { site } from '@/content/site'
import { api } from '@/lib/api'
import type { Package } from '@/types/domain'

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`

function toCourse(copy: CourseCopy, item: Package) {
  const lessons = `${count(item.lessonQuota, 'lesson')} of ${item.durationMinutes} minutes${item.lessonQuota === 1 ? '' : ' each'}`
  const durationLabel = count(item.lessonQuota * item.durationMinutes / 60, 'hour')
  const simulatorDetails = item.simulatorQuota
    ? `This package includes ${count(item.simulatorQuota, 'simulator session')}.`
    : 'This package has no simulator sessions.'
  return {
    ...copy,
    name: item.name,
    priceAmount: item.price,
    price: rupees.format(item.price),
    durationLabel,
    detail: `${durationLabel} · ${item.detail}`,
    lessonCount: item.lessonQuota,
    lessonDurationMinutes: item.durationMinutes,
    simulatorDetails,
    feeNote: item.licenceHelp && !item.governmentFee ? 'The government licence fee is charged on top.' : null,
    inclusions: [
      lessons,
      item.simulatorQuota > 0 && count(item.simulatorQuota, 'simulator session'),
      item.roadSigns && 'Road signs practice',
      item.theoryClasses && 'Theory classes',
      item.homePickup && 'Home pickup',
      item.licenceHelp && 'Help with your licence application',
    ].filter((text) => text !== false),
    notIncluded: [
      site.enrol.governmentNote,
      ...(item.extraLessonRate === null ? [] : [`Extra lesson: ${rupees.format(item.extraLessonRate)}.`]),
    ],
    faqs: [{ question: 'How many lessons do I get?', answer: `This package includes ${lessons}.` }, ...copy.faqs],
  }
}

export type Course = ReturnType<typeof toCourse>

/** The packages on sale in the database, each with its marketing text. */
export function useCourses() {
  return useQuery({
    queryKey: ['public-courses'],
    queryFn: async () => {
      const packages = await api.getPackages()
      // shortcut: a package without text here is not shown, write its text when the school adds one.
      return courseCopy.flatMap((copy) => {
        const item = packages.find(({ slug }) => slug === copy.slug)
        return item ? [toCourse(copy, item)] : []
      })
    },
  })
}
