import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Menu, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { site } from '@/content/site'
import { roleBasePaths } from '@/lib/roles'
import { useRoleStore } from '@/stores/roleStore'
import BrandMark from './BrandMark'

export default function PublicHeader({ homeMotion = false }: { homeMotion?: boolean }) {
  const [coursesOpen, setCoursesOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)
  const activeRole = useRoleStore((state) => state.activeRole)
  const account = activeRole
    ? { to: roleBasePaths[activeRole], label: site.navigation.account }
    : { to: '/login', label: site.navigation.login }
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

  useEffect(() => {
    if (!homeMotion) return

    const updateScrollState = () => setIsScrolled(window.scrollY > 8)
    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [homeMotion])

  return (
    <header className={`public-header${homeMotion ? ' public-header--motion' : ''}${isScrolled ? ' is-scrolled' : ''}`}>
      <div className="public-header-inner">
        <BrandMark />

        <nav aria-label={site.navigation.mainLabel} className="public-desktop-nav">
          <div className="public-courses-menu" ref={coursesMenu}>
            <button
              aria-controls="public-courses-dropdown"
              aria-expanded={coursesOpen}
              className="public-nav-link public-nav-trigger"
              onClick={() => setCoursesOpen((open) => !open)}
              type="button"
            >
              {site.navigation.courses}
              <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${coursesOpen ? 'rotate-180' : ''}`} />
            </button>
            {coursesOpen && (
              <div className="public-courses-dropdown" id="public-courses-dropdown">
                <div className="public-dropdown-heading">
                  <span>{site.navigation.findCourse}</span>
                  <Link onClick={() => setCoursesOpen(false)} to="/courses">{site.navigation.allCourses}</Link>
                </div>
                {site.courses.map((course) => (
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
                  </Link>
                ))}
              </div>
            )}
          </div>
          <Link className="public-nav-link" to="/about">{site.navigation.about}</Link>
          <Link className="public-nav-link" to="/contact">{site.navigation.contact}</Link>
        </nav>

        <div className="public-header-actions">
          <Link className="public-nav-link public-login-link" to={account.to}>{account.label}</Link>
          <Link className="public-enrol-button" to="/enrol">{site.navigation.enrol}</Link>
          <button
            aria-controls="public-mobile-drawer"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? site.navigation.mobileClose : site.navigation.mobileOpen}
            className="public-mobile-toggle"
            onClick={() => setMobileOpen((open) => !open)}
            type="button"
          >
            {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav aria-label={site.navigation.mobileLabel} className="public-mobile-drawer" id="public-mobile-drawer">
          <Link className="public-mobile-all-courses" onClick={() => setMobileOpen(false)} to="/courses">
            {site.navigation.allCourses}
          </Link>
          {site.courses.map((course) => (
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
            <Link onClick={() => setMobileOpen(false)} to="/about">{site.navigation.about}</Link>
            <Link onClick={() => setMobileOpen(false)} to="/contact">{site.navigation.contact}</Link>
          </div>
          <Link className="public-enrol-button public-mobile-enrol" onClick={() => setMobileOpen(false)} to="/enrol">
            {site.navigation.enrol}
          </Link>
        </nav>
      )}
    </header>
  )
}
