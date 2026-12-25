import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNavigation } from './useNavigation'

let scrolled = 0
beforeEach(() => {
  scrolled = 0
  vi.stubGlobal('scrollTo', (_: number, top: number) => { scrolled = top })
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrolled)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

function start() {
  const { result } = renderHook(() => useNavigation('a'))
  const go = (place: string) => act(() => result.current.go(place))
  return { result, go }
}

describe('useNavigation', () => {
  it('walks back and forward with mouse 4 and 5, one place per press', () => {
    const { result, go } = start()
    go('b'); go('c')
    fireEvent.mouseUp(window, { button: 3 })
    expect(result.current.place).toBe('b')
    fireEvent.mouseUp(window, { button: 3 })
    fireEvent.mouseUp(window, { button: 3 })
    expect(result.current.place).toBe('a')
    expect(result.current.canBack).toBe(false)
    fireEvent.mouseUp(window, { button: 4 })
    expect(result.current.place).toBe('b')
    fireEvent.mouseUp(window, { button: 0 })
    expect(result.current.place).toBe('b')
  })

  it('stops the webview from acting on the side buttons as well', () => {
    start()
    expect(fireEvent.mouseDown(window, { button: 3 })).toBe(false)
    expect(fireEvent.mouseUp(window, { button: 4 })).toBe(false)
    expect(fireEvent.mouseDown(window, { button: 0 })).toBe(true)
  })

  it('takes Alt with the arrow keys, and leaves plain arrows alone', () => {
    const { result, go } = start()
    go('b')
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(result.current.place).toBe('b')
    fireEvent.keyDown(window, { key: 'ArrowLeft', altKey: true })
    expect(result.current.place).toBe('a')
    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true })
    expect(result.current.place).toBe('b')
  })

  it('drops the way forward once a new place is opened, and never stacks the same place twice', () => {
    const { result, go } = start()
    go('b')
    act(() => result.current.back())
    go('c'); go('c')
    expect(result.current.canForward).toBe(false)
    act(() => result.current.back())
    expect(result.current.place).toBe('a')
  })

  it('returns to where the page was scrolled', () => {
    const { result, go } = start()
    scrolled = 1700
    go('b')
    expect(scrolled).toBe(0)
    act(() => result.current.back())
    expect(scrolled).toBe(1700)
  })
})
