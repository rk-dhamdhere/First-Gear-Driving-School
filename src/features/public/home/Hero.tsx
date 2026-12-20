import { useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { prefersReducedMotion } from '@/lib/motion'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const FRAME_COUNT = 71
const FRAME_BASE_PATH = '/hero-car'

function Hero() {
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useGSAP(() => {
    const section = root.current
    if (!section) {
      console.error('Unable to initialize the home hero section.')
      return
    }

    const drawingCanvas = canvas.current
    if (!drawingCanvas) {
      console.error('Unable to initialize the home hero canvas.')
      return
    }
    const canvasElement = drawingCanvas

    const context = drawingCanvas.getContext('2d')
    if (!context) {
      console.error('Unable to acquire a 2D context for the home hero canvas.')
      return
    }
    const drawingContext = context

    const reducedMotion = prefersReducedMotion()
    const initialImage = new Image()
    const frames: (CanvasImageSource | null)[] = new Array(FRAME_COUNT).fill(null)
    const abortController = new AbortController()
    let disposed = false
    let currentFrameIndex = 0
    let renderedFrameIndex = -1
    let cssWidth = 0
    let cssHeight = 0
    let preloadAnimationFrame = 0
    let scrollTrigger: ReturnType<typeof ScrollTrigger.create> | undefined

    frames[0] = initialImage
    initialImage.decoding = 'async'
    initialImage.fetchPriority = 'high'

    function drawFrame(index: number, force = false) {
      currentFrameIndex = index

      const requestedFrame = frames[index]
      const fallbackFrame = renderedFrameIndex >= 0 ? frames[renderedFrameIndex] : frames[0]
      const source = requestedFrame ?? fallbackFrame
      const sourceIndex = requestedFrame ? index : Math.max(renderedFrameIndex, 0)

      if (!source || (source instanceof HTMLImageElement && (!source.complete || source.naturalWidth === 0))) return
      if (!force && sourceIndex === renderedFrameIndex) return

      drawingContext.clearRect(0, 0, cssWidth, cssHeight)
      drawingContext.drawImage(source, 0, 0, cssWidth, cssHeight)
      renderedFrameIndex = sourceIndex
      canvasElement.dataset.frame = String(sourceIndex)
    }

    function resizeCanvas() {
      const bounds = canvasElement.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return

      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
      cssWidth = bounds.width
      cssHeight = bounds.height
      canvasElement.width = Math.round(cssWidth * pixelRatio)
      canvasElement.height = Math.round(cssHeight * pixelRatio)
      drawingContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      drawFrame(currentFrameIndex, true)
    }

    function handleInitialFrameLoad() {
      if (disposed) return
      resizeCanvas()
      canvasElement.dataset.ready = 'true'
    }

    function handleInitialFrameError() {
      if (!disposed) console.error(`Unable to load the home hero frame: ${FRAME_BASE_PATH}/000.webp`)
    }

    async function loadFrame(index: number) {
      const filename = `${String(index).padStart(3, '0')}.webp`

      try {
        const response = await fetch(`${FRAME_BASE_PATH}/${filename}`, { signal: abortController.signal })
        if (!response.ok) throw new Error(`Request failed with status ${response.status}`)

        const bitmap = await createImageBitmap(await response.blob())
        if (disposed) {
          bitmap.close()
          return
        }

        frames[index] = bitmap
        if (currentFrameIndex === index) drawFrame(index, true)
      } catch (error) {
        if (!disposed && !abortController.signal.aborted) {
          console.error(`Unable to preload the home hero frame: ${FRAME_BASE_PATH}/${filename}`, error)
        }
      }
    }

    async function preloadFrames() {
      if (typeof createImageBitmap !== 'function') {
        console.error('The browser does not support createImageBitmap; the hero car will remain on frame 0.')
        return
      }

      const batchSize = 6
      for (let start = 1; start < FRAME_COUNT && !disposed; start += batchSize) {
        const end = Math.min(start + batchSize, FRAME_COUNT)
        await Promise.all(Array.from({ length: end - start }, (_, offset) => loadFrame(start + offset)))
      }
    }

    initialImage.addEventListener('load', handleInitialFrameLoad)
    initialImage.addEventListener('error', handleInitialFrameError)
    window.addEventListener('resize', resizeCanvas, { passive: true })
    initialImage.src = `${FRAME_BASE_PATH}/000.webp`

    if (initialImage.complete) {
      if (initialImage.naturalWidth > 0) handleInitialFrameLoad()
      else handleInitialFrameError()
    }

    if (!reducedMotion) {
      scrollTrigger = ScrollTrigger.create({
        trigger: section,
        start: 'top top',
        end: () => `+=${Math.round(window.innerHeight * 2.5)}`,
        pin: true,
        scrub: 0.6,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: ({ progress }) => {
          const nextFrameIndex = Math.round(progress * (FRAME_COUNT - 1))
          if (nextFrameIndex !== currentFrameIndex) drawFrame(nextFrameIndex)
        },
      })

      preloadAnimationFrame = window.requestAnimationFrame(() => {
        void preloadFrames()
      })
    }

    return () => {
      disposed = true
      abortController.abort()
      window.cancelAnimationFrame(preloadAnimationFrame)
      scrollTrigger?.kill()
      initialImage.removeEventListener('load', handleInitialFrameLoad)
      initialImage.removeEventListener('error', handleInitialFrameError)
      window.removeEventListener('resize', resizeCanvas)

      for (const frame of frames) {
        if (frame instanceof ImageBitmap) frame.close()
      }
    }
  }, { scope: root })

  return (
    <section aria-labelledby="home-hero-title" className="home-car-hero" ref={root}>
      <div className="home-car-hero__copy">
        <p className="home-car-hero__eyebrow">LEARN TO</p>
        <h1 className="home-car-hero__wordmark" id="home-hero-title">DRIVE</h1>
      </div>
      <canvas
        aria-hidden="true"
        className="home-car-hero__canvas"
        height="458"
        ref={canvas}
        width="1280"
      />
    </section>
  )
}

export default Hero
