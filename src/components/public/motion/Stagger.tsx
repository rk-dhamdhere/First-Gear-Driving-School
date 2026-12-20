import { useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { prefersReducedMotion } from '@/lib/motion'

gsap.registerPlugin(useGSAP)

interface StaggerProps {
  as?: 'div' | 'ol'
  children: ReactNode
  className?: string
  onRoot?: (element: HTMLElement | null) => void
  selector?: string
}

export default function Stagger({
  as = 'div',
  children,
  className = '',
  onRoot,
  selector = ':scope > *',
}: StaggerProps) {
  const root = useRef<HTMLElement>(null)
  const setRoot = (element: HTMLDivElement | HTMLOListElement | null) => {
    root.current = element
    onRoot?.(element)
  }

  useGSAP(() => {
    const element = root.current
    if (!element || prefersReducedMotion()) return

    const items = element.querySelectorAll<HTMLElement>(selector)
    if (!items.length) return

    gsap.fromTo(
      items,
      { autoAlpha: 0, y: 28 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.8,
        ease: 'power3.out',
        stagger: 0.12,
        scrollTrigger: {
          trigger: element,
          start: 'top 85%',
          once: true,
        },
      },
    )
  }, { scope: root })

  const classes = `home-stagger ${className}`.trim()

  return as === 'ol'
    ? <ol className={classes} ref={setRoot}>{children}</ol>
    : <div className={classes} ref={setRoot}>{children}</div>
}
