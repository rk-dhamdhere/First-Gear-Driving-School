import { useRef } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { prefersReducedMotion } from '@/lib/motion'
import DriveCTAContent from './DriveCTAContent'

gsap.registerPlugin(useGSAP)

function HomeDriveCTA() {
  const root = useRef<HTMLElement>(null)

  useGSAP(() => {
    const section = root.current
    const image = section?.querySelector('.public-drive-cta-photo')
    if (!section || !image || prefersReducedMotion()) return

    gsap.fromTo(image, { y: -40 }, {
      y: 40,
      ease: 'none',
      scrollTrigger: {
        trigger: section,
        start: 'top bottom',
        end: 'bottom top',
        scrub: true,
      },
    })
  }, { scope: root })

  return <DriveCTAContent rootRef={root} />
}

export default HomeDriveCTA
