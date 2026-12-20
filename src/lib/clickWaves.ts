import '@/styles/click-waves.css'

/** Draws waves around the pointer on every mouse click. Touch screens have no pointer to draw around. */
export function startClickWaves() {
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const waves = document.createElement('span')
    waves.className = 'click-waves'
    waves.ariaHidden = 'true'
    waves.style.left = `${event.clientX}px`
    waves.style.top = `${event.clientY}px`
    waves.addEventListener('animationend', () => waves.remove())
    // A native dialog covers everything outside it, so its waves must be drawn inside.
    const layer = event.target instanceof Element && event.target.closest('dialog')
    ;(layer || document.body).append(waves)
  }, { capture: true })
}
