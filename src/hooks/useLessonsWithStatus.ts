import { useMemo } from 'react'
import { applyLessonStatusOverrides } from '@/lib/lessonStatus'
import type { MockLesson } from '@/mocks/types'
import { useLessonStatusStore } from '@/stores/lessonStatusStore'

const emptyLessons: MockLesson[] = []

export function useLessonsWithStatus(lessons?: MockLesson[]) {
  const statusOverrides = useLessonStatusStore((state) => state.statusOverrides)
  return useMemo(
    () => applyLessonStatusOverrides(lessons ?? emptyLessons, statusOverrides),
    [lessons, statusOverrides],
  )
}
