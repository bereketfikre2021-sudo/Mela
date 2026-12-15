import { useEffect } from 'react'

/**
 * Tracks the iOS virtual keyboard height via the VisualViewport API and
 * writes it to the CSS variable `--keyboard-height` on the `#root` element.
 *
 * When the keyboard opens, `window.visualViewport.height` shrinks.
 * The difference between `window.innerHeight` and that height is the
 * keyboard's intrusion height.  Bottom-pinned elements can then offset
 * themselves with `padding-bottom: var(--keyboard-height)` or equivalent.
 *
 * On Android with `interactive-widget=resizes-content` in the viewport meta
 * the browser already resizes the layout viewport, so the computed delta
 * stays near 0 — this hook is effectively a no-op there.
 *
 * The hook is intentionally side-effect only (no return value) so callers
 * don't need to wire up any state.
 */
export function useKeyboardHeight(): void {
  useEffect(() => {
    const vv = window.visualViewport
    // VisualViewport is not available in very old browsers / SSR environments.
    if (!vv) return

    const root = document.getElementById('root')
    if (!root) return

    function update() {
      // Guard: vv could theoretically become null between registration and
      // the first callback in some environments.
      if (!vv) return
      const keyboardHeight = Math.max(0, window.innerHeight - vv.height)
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
