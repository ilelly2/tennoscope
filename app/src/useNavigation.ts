import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Mouse buttons 4 and 5, as the DOM numbers them. */
const MOUSE_BACK = 3
const MOUSE_FORWARD = 4

interface Trail<Place> { places: Place[]; at: number }

/** How long a page being returned to may take to grow back to its scroll position. */
const SETTLE_MS = 2000

const samePlace = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

/**
 * Where the player has been, walked like a browser's history: mouse 4 and 5, or Alt with the
 * arrow keys. Kept here rather than in `window.history` so the webview's own handling of those
 * buttons has nothing to walk and a press can never move twice. Going back returns to the scroll
 * position the place was left at.
 */
export function useNavigation<Place>(start: Place) {
  const [trail, setTrail] = useState<Trail<Place>>({ places: [start], at: 0 })
  const scrolls = useRef<number[]>([])
  const restore = useRef<number | null>(null)
  const current = useRef(trail)
  useEffect(() => { current.current = trail }, [trail])

  const go = useCallback((place: Place) => {
    const { places, at } = current.current
    if (samePlace(places[at], place)) return
    scrolls.current[at] = window.scrollY
    scrolls.current.length = at + 1
    restore.current = 0
    const next = { places: [...places.slice(0, at + 1), place], at: at + 1 }
    current.current = next
    setTrail(next)
  }, [])

  const step = useCallback((by: -1 | 1) => {
    const { places, at } = current.current
    if (!places[at + by]) return
    scrolls.current[at] = window.scrollY
    restore.current = scrolls.current[at + by] ?? 0
    const next = { places, at: at + by }
    current.current = next
    setTrail(next)
  }, [])
  const back = useCallback(() => step(-1), [step])
  const forward = useCallback(() => step(1), [step])

  useLayoutEffect(() => {
    const target = restore.current
    if (target === null) return
    restore.current = null
    window.scrollTo(0, target)
    if (target === 0) return
    // A page that loads its list is short at first and cannot scroll that far yet. Keep asking
    // until it can, unless the player starts to move it.
    const deadline = performance.now() + SETTLE_MS
    let frame = 0
    const stop = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('pointerdown', stop)
      window.removeEventListener('keydown', stop)
    }
    const settle = () => {
      if (Math.abs(window.scrollY - target) <= 1 || performance.now() > deadline) return stop()
      window.scrollTo(0, target)
      frame = requestAnimationFrame(settle)
    }
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('pointerdown', stop)
    window.addEventListener('keydown', stop)
    frame = requestAnimationFrame(settle)
    return stop
  }, [trail])

  useEffect(() => {
    const isSide = (event: MouseEvent) => event.button === MOUSE_BACK || event.button === MOUSE_FORWARD
    const hold = (event: MouseEvent) => { if (isSide(event)) event.preventDefault() }
    const release = (event: MouseEvent) => {
      if (!isSide(event)) return
      event.preventDefault()
      step(event.button === MOUSE_BACK ? -1 : 1)
    }
    const key = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('mousedown', hold)
    window.addEventListener('mouseup', release)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('mousedown', hold)
      window.removeEventListener('mouseup', release)
      window.removeEventListener('keydown', key)
    }
  }, [step])

  return { place: trail.places[trail.at], go, back, forward, canBack: trail.at > 0, canForward: trail.at < trail.places.length - 1 }
}
