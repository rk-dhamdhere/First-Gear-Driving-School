import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'

gsap.registerPlugin(ScrollTrigger)

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function startHomeMotion() {
  if (prefersReducedMotion()) return () => undefined

  const lenis = new Lenis({ autoRaf: false })
  const updateScrollTrigger = () => ScrollTrigger.update()
  const tick = (time: number) => lenis.raf(time * 1000)
  const refreshFrame = window.requestAnimationFrame(() => ScrollTrigger.refresh())

  lenis.on('scroll', updateScrollTrigger)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)

  return () => {
    window.cancelAnimationFrame(refreshFrame)
    lenis.off('scroll', updateScrollTrigger)
    gsap.ticker.remove(tick)
    lenis.destroy()
    gsap.ticker.lagSmoothing(500, 33)
  }
}
