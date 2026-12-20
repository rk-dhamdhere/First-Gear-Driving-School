import { Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Reveal from '@/components/public/motion/Reveal'

interface LazyHomeSectionProps {
  children: ReactNode
  className: string
}

function SectionSkeleton() {
  return (
    <div aria-hidden="true" className="home-section-skeleton">
      <span className="home-skeleton-line home-skeleton-line--eyebrow" />
      <span className="home-skeleton-line home-skeleton-line--heading" />
      <span className="home-skeleton-line home-skeleton-line--copy" />
      <div className="home-skeleton-cards">
        <span />
        <span />
        <span />
      </div>
    </div>
  )
}

export default function LazyHomeSection({ children, className }: LazyHomeSectionProps) {
  const root = useRef<HTMLDivElement>(null)
  const [shouldLoad, setShouldLoad] = useState(
    () => typeof window === 'undefined' || !('IntersectionObserver' in window),
  )

  useEffect(() => {
    const element = root.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      setShouldLoad(true)
      observer.disconnect()
    }, { rootMargin: '600px 0px' })

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const style = { '--home-section-min-height': 'var(--home-slot-min-height)' } as CSSProperties

  return (
    <div className={`home-lazy-section ${className}`} ref={root} style={style}>
      {shouldLoad ? (
        <Suspense fallback={<SectionSkeleton />}>
          <Reveal>{children}</Reveal>
        </Suspense>
      ) : (
        <SectionSkeleton />
      )}
    </div>
  )
}
