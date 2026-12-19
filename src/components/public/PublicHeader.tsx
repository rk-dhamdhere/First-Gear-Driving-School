import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'
import BrandMark from './BrandMark'

export default function PublicHeader() {
  const [coursesOpen, setCoursesOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const coursesMenu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!coursesMenu.current?.contains(event.target as Node)) setCoursesOpen(false)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCoursesOpen(false)
        setMobileOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <BrandMark />

        <nav aria-label="Main navigation" className="public-desktop-nav">
          <div className="public-courses-menu" ref={coursesMenu}>
            <button
              aria-controls="public-courses-dropdown"
              aria-expanded={coursesOpen}
              className="public-nav-link public-nav-trigger"
              onClick={() => setCoursesOpen((open) => !open)}
              type="button"
            >
              Courses
              <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${coursesOpen ? 'rotate-180' : ''}`} />
            </button>
            {coursesOpen && (
              <div className="public-courses-dropdown" id="public-courses-dropdown">
                <div className="public-dropdown-heading">
                  <span>Find your fit</span>
                  <Link onClick={() => setCoursesOpen(false)} to="/courses">All courses</Link>
                </div>
                {publicSite.courses.map((course) => (
                  <Link
                    className="public-course-link"
                    key={course.slug}
                    onClick={() => setCoursesOpen(false)}
                    to={`/courses/${course.slug}`}
                  >
                    <span>
                      <strong>{course.title}</strong>
                      <small>{course.description}</small>
                    </span>
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                ))}
              </div>
            )}
          </div>
          <Link className="public-nav-link" to="/about">About</Link>
          <Link className="public-nav-link" to="/contact">Contact</Link>
        </nav>

        <div className="public-header-actions">
          <Link className="public-enrol-button" to="/enrol">Enrol now</Link>
          <button
            aria-controls="public-mobile-drawer"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            className="public-mobile-toggle"
            onClick={() => setMobileOpen((open) => !open)}
            type="button"
          >
            {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav aria-label="Mobile navigation" className="public-mobile-drawer" id="public-mobile-drawer">
          <Link className="public-mobile-all-courses" onClick={() => setMobileOpen(false)} to="/courses">
            All courses <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
          {publicSite.courses.map((course) => (
            <Link
              className="public-mobile-course"
              key={course.slug}
              onClick={() => setMobileOpen(false)}
              to={`/courses/${course.slug}`}
            >
              <strong>{course.title}</strong>
              <small>{course.description}</small>
            </Link>
          ))}
          <div className="public-mobile-secondary-links">
            <Link onClick={() => setMobileOpen(false)} to="/about">About</Link>
            <Link onClick={() => setMobileOpen(false)} to="/contact">Contact</Link>
          </div>
          <Link className="public-enrol-button public-mobile-enrol" onClick={() => setMobileOpen(false)} to="/enrol">
            Enrol now
          </Link>
        </nav>
      )}
    </header>
  )
}
