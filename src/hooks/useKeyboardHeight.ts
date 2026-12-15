import { useEffect } from 'react'

/**
 * Tracks the iOS virtual keyboard height via the VisualViewport API and
 * writes it to the CSS variable `--keyboard-height` on the `#root` element.
 *
 * When the keyboard opens, `window.visualViewport.height` shrinks and
 * `visualViewport.offsetTop` increases (the viewport scrolls up to keep
 * the focused input visible). The keyboard height equals the difference
 * between the layout viewport height and the visual viewport's bottom edge.
 *
 * We derive layout height from `document.documentElement.clientHeight`
 * rather than `window.innerHeight` because on iOS Safari `window.innerHeight`
 * does not update when the keyboard opens — it reflects the collapsed/expanded
 * URL bar state and can be off by 50–80px. `clientHeight` is stable and
 * reflects the full CSS layout viewport height reliably.
 *
 * On Android with `interactive-widget=resizes-content` in the viewport meta,
 * the browser already resizes the layout viewport, so the computed delta
 * stays near 0 — this hook is effectively a no-op there.
 */
export function useKeyboardHeight(): void {
  useEffect(() => {
    const vv = window.visualViewport
    // VisualViewport is not available in very old browsers / SSR environments.
    if (!vv) return

    const root = document.getElementById('root')
    if (!root) return

    function update() {
      if (!vv) return
      // Layout viewport height: stable on iOS, unaffected by keyboard or URL bar.
      const layoutHeight = document.documentElement.clientHeight
      // Visual viewport bottom edge relative to the layout viewport top.
      const visualBottom = vv.offsetTop + vv.height
      // Positive when the keyboard intrudes; 0 when closed.
      const keyboardHeight = Math.max(0, layoutHeight - visualBottom)
      root!.style.setProperty('--keyboard-height', `${keyboardHeight}px`)
    }

    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)

    // Set initial value (keyboard is closed at mount time).
    update()

    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      root.style.removeProperty('--keyboard-height')
    }
  }, [])
}
