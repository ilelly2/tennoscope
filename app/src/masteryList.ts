import { useCallback, useState } from 'react'

/** The items the player chose to work on, kept in this window like the other display preferences. */
const LIST_KEY = 'tennoscope.mastery-list'

export function readMasteryList(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(LIST_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((path): path is string => typeof path === 'string') : []
  } catch {
    return []
  }
}

function writeMasteryList(list: readonly string[]): void {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(list))
  } catch {
    // A list that cannot be saved still works until the window closes.
  }
}

export interface MasteryList { paths: readonly string[]; toggle: (path: string) => void }

export function useMasteryList(): MasteryList {
  const [paths, setPaths] = useState(readMasteryList)
  const toggle = useCallback((path: string) => {
    setPaths(current => {
      const next = current.includes(path) ? current.filter(entry => entry !== path) : [...current, path]
      writeMasteryList(next)
      return next
    })
  }, [])
  return { paths, toggle }
}
