import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'

export function PromoBar() {
  return (
    <aside className="fg-promo-bar" aria-label="Seasonal offer">
      <div className="fg-promo-inner">
        <span className="fg-promo-label">FirstGear seasonal offer</span>
        <span aria-hidden="true">✦</span>
        <span>Extra road practice, on us</span>
        <span className="fg-promo-chip">ENDS 31 DEC</span>
        <a className="hidden text-sm font-bold text-white underline decoration-white/50 underline-offset-4 sm:inline" href="#courses">
          See courses
        </a>
      </div>
    </aside>
  )
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`fg-eyebrow ${className}`}>{children}</p>
}

type ButtonVariant = 'primary' | 'enrol' | 'outline' | 'text'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  arrow?: boolean
}

export function Button({
  variant = 'primary',
  arrow = variant !== 'enrol',
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button className={`fg-button fg-button-${variant} ${className}`} type={type} {...props}>
      {children}
      {arrow && <ArrowRight aria-hidden="true" className="size-4" />}
    </button>
  )
}

export function Ribbon({ children }: { children: ReactNode }) {
  return <span className="fg-ribbon">{children}</span>
}

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean
}

export function Chip({ children, selected = false, ...props }: ChipProps) {
  return (
    <button className="fg-chip" type="button" aria-pressed={selected} {...props}>
      {children}
    </button>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <article className={`fg-card ${className}`}>{children}</article>
}

interface CarouselProps {
  items: ReactNode[]
  label: string
  variant?: 'slides' | 'horizontal'
}

export function Carousel({ items, label, variant = 'slides' }: CarouselProps) {
  if (variant === 'horizontal') {
    return <HorizontalCarousel items={items} label={label} />
  }

  return <SlideCarousel items={items} label={label} />
}

function SlideCarousel({ items, label }: { items: ReactNode[]; label: string }) {
  const [activeIndex, setActiveIndex] = useState(0)
  const lastIndex = items.length - 1

  return (
    <div aria-label={label} className="grid gap-5">
      <div className="overflow-hidden">
        <div
          className="fg-carousel-track"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {items.map((item, index) => (
            <div
              aria-hidden={index !== activeIndex}
              className="fg-carousel-slide"
              inert={index !== activeIndex}
              key={index}
            >
              {item}
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-5">
        <div
          className="fg-progress flex-1"
          role="progressbar"
          aria-label="Carousel position"
          aria-valuemin={1}
          aria-valuemax={items.length}
          aria-valuenow={activeIndex + 1}
        >
          <span style={{ width: `${((activeIndex + 1) / items.length) * 100}%` }} />
        </div>
        <div className="flex gap-2">
          <button
            aria-label="Previous course"
            className="grid size-10 place-items-center rounded-full border border-border bg-white transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            disabled={activeIndex === 0}
            onClick={() => setActiveIndex((index) => Math.max(0, index - 1))}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label="Next course"
            className="grid size-10 place-items-center rounded-full border border-border bg-white transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            disabled={activeIndex === lastIndex}
            onClick={() => setActiveIndex((index) => Math.min(lastIndex, index + 1))}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

function HorizontalCarousel({ items, label }: { items: ReactNode[]; label: string }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [scrollState, setScrollState] = useState({ position: 0, maximum: 0 })
  const progress = scrollState.maximum > 0
    ? Math.min(100, Math.round((scrollState.position / scrollState.maximum) * 100))
    : 100

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const updateScrollState = () => {
      setScrollState({
        position: viewport.scrollLeft,
        maximum: Math.max(0, viewport.scrollWidth - viewport.clientWidth),
      })
    }

    updateScrollState()
    viewport.addEventListener('scroll', updateScrollState, { passive: true })
    const resizeObserver = new ResizeObserver(updateScrollState)
    resizeObserver.observe(viewport)
    if (viewport.firstElementChild) resizeObserver.observe(viewport.firstElementChild)

    return () => {
      viewport.removeEventListener('scroll', updateScrollState)
      resizeObserver.disconnect()
    }
  }, [items.length])

  const scroll = (direction: -1 | 1) => {
    const viewport = viewportRef.current
    const track = viewport?.firstElementChild
    const firstSlide = track?.firstElementChild
    if (!(viewport instanceof HTMLElement) || !(track instanceof HTMLElement) || !(firstSlide instanceof HTMLElement)) return

    const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    viewport.scrollBy({ left: direction * (firstSlide.getBoundingClientRect().width + gap), behavior })
  }

  return (
    <div className="fg-horizontal-carousel">
      <div aria-label={`${label} carousel`} className="fg-horizontal-carousel-viewport" ref={viewportRef} role="region" tabIndex={0}>
        <div className="fg-horizontal-carousel-track">
          {items.map((item, index) => (
            <div className="fg-horizontal-carousel-slide" key={index}>
              {item}
            </div>
          ))}
        </div>
      </div>
      <div className="fg-horizontal-carousel-controls">
        <div
          aria-label="Carousel position"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={progress}
          className="fg-progress"
          role="progressbar"
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        <div className="fg-horizontal-carousel-arrows">
          <button
            aria-label={`Previous ${label.toLowerCase()}`}
            className="fg-horizontal-carousel-arrow"
            disabled={scrollState.position <= 1}
            onClick={() => scroll(-1)}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label={`Next ${label.toLowerCase()}`}
            className="fg-horizontal-carousel-arrow"
            disabled={scrollState.position >= scrollState.maximum - 1}
            onClick={() => scroll(1)}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

export function SegmentedControl({
  options,
  value,
  onChange,
}: {
  options: string[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="fg-segmented" role="group" aria-label="Choose course type">
      {options.map((option) => (
        <button
          aria-pressed={value === option}
          className="fg-segment"
          key={option}
          onClick={() => onChange(option)}
          type="button"
        >
          {option}
        </button>
      ))}
    </div>
  )
}

export function RadioCourseRow({
  name,
  groupName = 'course',
  description,
  price,
  value,
  checked,
  onChange,
}: {
  name: string
  groupName?: string
  description: string
  price: string
  value: string
  checked: boolean
  onChange: (value: string) => void
}) {
  return (
    <label className="fg-radio-row">
      <span className="flex items-center gap-3">
        <input
          checked={checked}
          name={groupName}
          onChange={() => onChange(value)}
          type="radio"
          value={value}
        />
        <span>
          <span className="block font-bold">{name}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{description}</span>
        </span>
      </span>
      <span className="font-bold">{price}</span>
    </label>
  )
}

export function Accordion({
  question,
  answer,
  open = false,
}: {
  question: string
  answer: string
  open?: boolean
}) {
  return (
    <details className="fg-accordion" open={open}>
      <summary>{question}</summary>
      <p>{answer}</p>
    </details>
  )
}
