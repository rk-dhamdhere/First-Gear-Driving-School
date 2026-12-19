import { useState } from 'react'
import { ArrowUpRight, Bike, CarFront, Check, Clock3, Play } from 'lucide-react'
import {
  Accordion,
  Button,
  Card,
  Carousel,
  Chip,
  Eyebrow,
  PromoBar,
  RadioCourseRow,
  Ribbon,
  SegmentedControl,
} from '@/components/design-system/components'

const colors = [
  { name: 'Canvas', value: '#F3F2EE', className: 'bg-canvas' },
  { name: 'Card', value: '#FFFFFF', className: 'bg-paper' },
  { name: 'Ink', value: '#18181A', className: 'bg-ink' },
  { name: 'Road yellow', value: '#FFC900', className: 'bg-primary' },
  { name: 'Tip mint', value: '#E6F7F1', className: 'bg-mint' },
]

const courseSlides = [
  {
    name: 'First-time car',
    detail: 'Start steady, build real-road confidence.',
    sessions: '20 hours · 1-on-1',
    icon: <CarFront aria-hidden="true" className="size-6" />,
  },
  {
    name: 'Two-wheeler basics',
    detail: 'Get comfortable with balance and traffic.',
    sessions: '10 hours · 1-on-1',
    icon: <Bike aria-hidden="true" className="size-6" />,
  },
  {
    name: 'Road confidence',
    detail: 'Refresh your skills for the roads you drive.',
    sessions: '5 hours · 1-on-1',
    icon: <CarFront aria-hidden="true" className="size-6" />,
  },
]

function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string
  title: string
  description: string
}) {
  return (
    <div className="mb-8 grid gap-3 md:grid-cols-[0.8fr_1.2fr] md:items-end">
      <Eyebrow>{eyebrow}</Eyebrow>
      <div>
        <h2 className="fg-heading max-w-3xl">{title}</h2>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

function DesignSystemPage() {
  const [courseType, setCourseType] = useState('Car')
  const [selectedChip, setSelectedChip] = useState('All')
  const [selectedCourse, setSelectedCourse] = useState('comprehensive-car')

  return (
    <div className="fg-page">
      <PromoBar />

      <header className="fg-container flex h-[5.25rem] items-center justify-between border-b border-border">
        <a aria-label="FirstGear home" className="flex items-center gap-2.5 text-ink no-underline" href="#top">
          <span className="grid size-9 place-items-center rounded-full bg-primary text-sm font-black">FG</span>
          <span className="text-lg font-extrabold tracking-tight">FirstGear</span>
        </a>
        <nav aria-label="Main navigation" className="hidden items-center gap-8 text-sm font-semibold md:flex">
          <a className="text-ink no-underline hover:underline" href="#foundations">Foundations</a>
          <a className="text-ink no-underline hover:underline" href="#components">Components</a>
          <a className="text-ink no-underline hover:underline" href="#courses">Courses</a>
        </nav>
        <Button variant="enrol" arrow={false}>Enrol</Button>
      </header>

      <main id="top">
        <section className="fg-container grid min-h-[38rem] items-center gap-10 py-16 md:grid-cols-[1.05fr_0.95fr] md:py-24">
          <div>
            <Eyebrow>FirstGear · Driving School · Kochi</Eyebrow>
            <h1 className="fg-display mt-6 max-w-3xl">DRIVE<br />YOUR WAY.</h1>
            <p className="mt-7 max-w-md text-lg leading-relaxed text-body">
              Patient, one-to-one driving lessons that turn practice into confidence.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button>Find your course</Button>
              <Button variant="outline">How it works</Button>
            </div>
            <p className="mt-8 text-sm font-semibold text-muted-foreground">
              <span className="mr-2 text-primary">●</span>Personal coaching · Doorstep pickup · Flexible slots
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-[32rem]">
            <div aria-hidden="true" className="absolute -right-4 -top-5 size-24 rounded-full bg-primary sm:-right-8 sm:size-32" />
            <Card className="relative overflow-hidden p-3 sm:p-4">
              <div className="relative grid min-h-[22rem] place-items-center overflow-hidden rounded-[1.25rem] bg-[#F9E9B2]">
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-24 bg-[#E4D9BD]" />
                <div aria-hidden="true" className="absolute bottom-0 left-1/2 h-48 w-28 -translate-x-1/2 rounded-t-[50%] bg-ink" />
                <div aria-hidden="true" className="absolute bottom-0 left-1/2 h-36 w-2 -translate-x-1/2 border-x-2 border-dashed border-white/80" />
                <div className="relative z-10 grid size-32 place-items-center rounded-full bg-white shadow-raised">
                  <CarFront aria-hidden="true" className="size-16 stroke-[1.5]" />
                </div>
                <div className="absolute left-4 top-4 rounded-full bg-white px-4 py-2 text-xs font-bold shadow-card">
                  <span className="mr-2 text-primary">●</span>Learning at your pace
                </div>
                <span className="absolute right-4 top-4 rounded-full bg-white/80 p-3 text-ink">
                  <ArrowUpRight aria-hidden="true" className="size-5" />
                </span>
              </div>
            </Card>
            <div className="absolute -bottom-5 -left-3 max-w-[15rem] rounded-2xl bg-white p-4 shadow-raised sm:-left-8">
              <p className="text-sm font-bold">Small steps. Big confidence.</p>
              <p className="mt-1 text-xs text-muted-foreground">A familiar instructor by your side.</p>
            </div>
          </div>
        </section>

        <section className="bg-white py-8">
          <div className="fg-container grid grid-cols-2 gap-6 sm:grid-cols-4">
            {[
              ['1-on-1', 'Personal lessons'],
              ['Doorstep', 'Pickup options'],
              ['Flexible', 'Morning & evening'],
              ['FirstGear', 'Here for your journey'],
            ].map(([value, label]) => (
              <div className="py-2" key={label}>
                <p className="text-lg font-extrabold tracking-tight">{value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="fg-container py-20 md:py-28" id="foundations">
          <SectionTitle
            eyebrow="01 · Foundations"
            title="Warm, clear, and made to move."
            description="A light-first palette, confident typography, and rounded surfaces keep every step easy to find."
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {colors.map((color) => (
              <Card className="overflow-hidden p-2" key={color.name}>
                <div className={`h-24 rounded-[1.125rem] ${color.className}`} />
                <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-4">
                  <span className="text-sm font-bold">{color.name}</span>
                  <span className="text-[0.65rem] font-semibold tracking-wide text-muted-foreground">{color.value}</span>
                </div>
              </Card>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
            <Card className="p-6 sm:p-8">
              <Eyebrow>Type · Overpass</Eyebrow>
              <p className="fg-display mt-5 text-6xl">Aa</p>
              <h3 className="mt-5 text-2xl font-bold tracking-tight">Confidence comes with practice.</h3>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
                Big, tight headlines make a clear first impression. Body copy stays friendly and easy to scan.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-canvas px-3 py-2">900 wordmark</span>
                <span className="rounded-full bg-canvas px-3 py-2">600–700 headings</span>
                <span className="rounded-full bg-canvas px-3 py-2">400 body</span>
              </div>
            </Card>
            <Card className="flex flex-col justify-between gap-8 p-6 sm:p-8">
              <div>
                <Eyebrow>Helpful by design · Tip</Eyebrow>
                <div className="mt-5 rounded-2xl bg-mint p-5 sm:p-6">
                  <p className="font-bold">Take the next turn slowly.</p>
                  <p className="mt-2 text-sm leading-relaxed text-body">
                    Check your mirrors, signal early, and make one calm move at a time.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Ribbon>+2 free sessions</Ribbon>
                <span className="text-xs text-muted-foreground">A little extra time on the road.</span>
              </div>
            </Card>
          </div>
        </section>

        <section className="bg-white py-20 md:py-28" id="components">
          <div className="fg-container">
            <SectionTitle
              eyebrow="02 · Components"
              title="Every detail points forward."
              description="Tap around to see the selected, disabled, and expanded states used across the FirstGear experience."
            />
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-6 sm:p-8">
                <Eyebrow>Buttons · Links · Chips</Eyebrow>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Button>Book a lesson</Button>
                  <Button variant="enrol" arrow={false}>Enrol</Button>
                  <Button variant="outline">Compare courses</Button>
                  <Button variant="text">See all courses</Button>
                </div>
                <div className="mt-8 flex flex-wrap gap-2">
                  {['All', 'Car', 'Two-wheeler'].map((chip) => (
                    <Chip key={chip} selected={selectedChip === chip} onClick={() => setSelectedChip(chip)}>
                      {chip}
                    </Chip>
                  ))}
                </div>
              </Card>

              <Card className="p-6 sm:p-8">
                <Eyebrow>Course type · Segmented control</Eyebrow>
                <div className="mt-5">
                  <SegmentedControl options={['Car', 'Two-wheeler']} value={courseType} onChange={setCourseType} />
                </div>
                <div className="mt-8">
                  <Eyebrow>Choose a course</Eyebrow>
                  <div className="mt-3 grid gap-2">
                    <RadioCourseRow
                      name="Comprehensive car"
                      description="20 hours · Beginner"
                      price="₹18,000"
                      value="comprehensive-car"
                      checked={selectedCourse === 'comprehensive-car'}
                      onChange={setSelectedCourse}
                    />
                    <RadioCourseRow
                      name="Basic car"
                      description="10 hours · Beginner"
                      price="₹12,699"
                      value="basic-car"
                      checked={selectedCourse === 'basic-car'}
                      onChange={setSelectedCourse}
                    />
                  </div>
                </div>
              </Card>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <Card className="p-6 sm:p-8">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <Eyebrow>Carousel · Course cards</Eyebrow>
                    <h3 className="mt-3 text-2xl font-bold tracking-tight">Find your starting point.</h3>
                  </div>
                  <span className="hidden text-xs text-muted-foreground sm:inline">01 — 03</span>
                </div>
                <div className="mt-6">
                  <Carousel
                    label="Featured driving courses"
                    items={courseSlides.map((course) => (
                      <article className="grid min-h-56 gap-6 rounded-2xl bg-canvas p-5 sm:grid-cols-[1fr_auto] sm:items-end sm:p-7" key={course.name}>
                        <div>
                          <span className="mb-5 grid size-12 place-items-center rounded-full bg-primary">{course.icon}</span>
                          <p className="text-xl font-bold">{course.name}</p>
                          <p className="mt-2 max-w-md text-sm text-muted-foreground">{course.detail}</p>
                        </div>
                        <div className="sm:text-right">
                          <p className="text-xs font-semibold text-muted-foreground">{course.sessions}</p>
                          <Button variant="text" className="mt-3">Explore course</Button>
                        </div>
                      </article>
                    ))}
                  />
                </div>
              </Card>

              <Card className="p-6 sm:p-8">
                <Eyebrow>Accordion · Common questions</Eyebrow>
                <div className="mt-4">
                  <Accordion
                    open
                    question="What happens in my first lesson?"
                    answer="Meet your instructor, get comfortable with the car, and start with the basics at your pace."
                  />
                  <Accordion
                    question="Can I choose my lesson time?"
                    answer="Yes. Choose from available morning and evening slots when you book."
                  />
                  <Accordion
                    question="Do you offer pickup?"
                    answer="Doorstep pickup is available within our active service areas."
                  />
                </div>
              </Card>
            </div>
          </div>
        </section>

        <section className="fg-container py-20 md:py-28" id="courses">
          <SectionTitle
            eyebrow="03 · A little extra"
            title="Make the next mile yours."
            description="One patient instructor, one clear plan, and a little more practice when you need it."
          />
          <div className="fg-ink-section grid gap-8 p-7 sm:p-10 md:grid-cols-[1.05fr_0.95fr] md:items-center md:p-14">
            <div>
              <Eyebrow className="text-white/60">Ready when you are · FirstGear</Eyebrow>
              <h2 className="mt-5 max-w-xl text-4xl font-bold leading-[0.98] tracking-[-0.05em] sm:text-6xl">
                Your road.<br />Your next move.
              </h2>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-white/70">
                Get started with a friendly conversation about the course that fits you.
              </p>
              <Button className="mt-7">Let&apos;s get started</Button>
            </div>
            <div className="relative grid min-h-64 place-items-center overflow-hidden rounded-3xl bg-[#292a2d]">
              <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-20 bg-[#34363b]" />
              <span className="relative z-10 grid size-16 place-items-center rounded-full bg-primary text-ink">
                <Play aria-hidden="true" className="ml-1 size-6 fill-current" />
              </span>
              <span className="absolute bottom-4 left-4 z-10 inline-flex items-center gap-2 text-xs font-semibold text-white/75">
                <Clock3 aria-hidden="true" className="size-3.5" /> 01:24 · How lessons work
              </span>
              <span className="absolute right-4 top-4 z-10 rounded-full bg-white/10 px-3 py-1 text-[0.65rem] font-bold uppercase tracking-widest text-white">
                FirstGear film
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-ink py-8 text-white">
        <div className="fg-container flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-extrabold tracking-tight">FirstGear</span>
          <span className="text-xs text-white/60">Good habits start here. · Kochi</span>
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-white/80">
            Built for the road <Check aria-hidden="true" className="size-4 text-primary" />
          </span>
        </div>
      </footer>
    </div>
  )
}

export default DesignSystemPage
