import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const backend = vi.hoisted(() => ({ getMasteryCatalog: vi.fn(), getAcquisitionGuide: vi.fn() }))
vi.mock('./backend', () => backend)

import type { AppView, MasteryEntry } from './backend'
import { resetGuideCacheForTests } from './guideCache'
import { DEFAULT_FILTERS, type Holdings } from './mastery'
import { useMasteryList } from './masteryList'
import { MasteryPage } from './MasteryPage'

function entry(name: string, overrides: Partial<MasteryEntry> = {}): MasteryEntry {
  return {
    path: `/${name}`, name, image_url: `${name}.png`, class: 'primary', prime: false, mastery_rank: 0, max_rank: 30, rank_points: 100,
    vaulted: false, source: `Where ${name} is sold`, build: { credits: 1000, seconds: 3600, quantity: 1 },
    components: [
      { path: `/${name}Blueprint`, name: 'Blueprint', image_url: null, count: 1, kind: 'blueprint', blueprint: null, recipe: [], build: null },
      { path: '/Ferrite', name: 'Ferrite', image_url: 'ferrite.png', count: 100, kind: 'resource', blueprint: null, recipe: [], build: null },
    ],
    ...overrides,
  }
}
const entries = [
  entry('Braton'), entry('Soma'), entry('Lex', { class: 'secondary' }), entry('Skana', { class: 'melee' }),
  entry('Rhino', { class: 'frame', rank_points: 200 }), entry('Rhino Prime', { class: 'frame', prime: true, rank_points: 200 }),
]
const holdings: Holdings = {
  held: new Map([['/Braton', 1], ['/LexBlueprint', 1], ['/Ferrite', 500]]),
  mastered: new Set(['/Skana']),
  account: { rank: 14, credits: 1000, ranks: { '/Braton': 12 }, building: {} },
}

const onOpen = vi.fn()
function Page({ available = true }: { available?: boolean }) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const view = { mastery: { available, items: [], totals: [], account: holdings.account } } as unknown as AppView
  return <MasteryPage view={view} holdings={holdings} list={useMasteryList()} filters={filters} onFilters={setFilters} onOpen={onOpen}/>
}
const cards = (list: string) => within(screen.getByRole('list', { name: list })).getAllByRole('article').map(card => card.getAttribute('aria-label'))
const press = (group: string, name: string) => userEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }))

beforeEach(() => {
  resetGuideCacheForTests()
  localStorage.clear()
  onOpen.mockReset()
  backend.getMasteryCatalog.mockReset().mockResolvedValue(entries)
  backend.getAcquisitionGuide.mockReset().mockResolvedValue(null)
})
afterEach(cleanup)

it('recommends the quickest mastery, with the points and the next step of each', async () => {
  render(<Page/>)
  const next = await screen.findByRole('region', { name: 'Quickest mastery for you' })
  expect(next).toHaveTextContent('You are Mastery Rank 14')
  expect(next).toHaveTextContent('72,500 points')
  const rows = within(next).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Braton')
  expect(rows[0]).toHaveTextContent('Rank it up: 12 of 30')
  expect(rows[0]).toHaveTextContent('+1,800')
  expect(rows[1]).toHaveTextContent('Lex')
  expect(rows[1]).toHaveTextContent('Ready to build now')
  expect(rows[2]).toHaveTextContent('Only the blueprint is missing')
  expect(rows[2]).toHaveTextContent('Where Rhino is sold')
  await userEvent.click(within(rows[1]).getByRole('button', { name: 'Lex: Ready to build now' }))
  expect(onOpen).toHaveBeenCalledWith('/Lex', 'Lex')
})

it('hides mastered items until asked, and filters by type, ownership and readiness', async () => {
  render(<Page/>)
  await screen.findByRole('list', { name: 'Mastery items' })
  expect(cards('Mastery items')).not.toContain('Skana')
  await press('Mastery', 'Mastered')
  expect(cards('Mastery items')).toEqual(['Skana'])
  expect(screen.getByRole('article', { name: 'Skana' })).toHaveTextContent('Mastered · not owned now')
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  await press('Build', 'Ready to build')
  expect(cards('Mastery items')).toEqual(['Lex'])
  await press('Build', 'All')
  await press('Owned', 'Owned')
  expect(cards('Mastery items')).toEqual(['Braton'])
  await press('Owned', 'All')
  await press('Equipment types', 'Secondary 0/1')
  expect(cards('Mastery items')).toEqual(['Lex'])
})

it('splits Warframes into normal and Prime sections', async () => {
  render(<Page/>)
  await screen.findByRole('list', { name: 'Mastery items' })
  await press('Equipment types', 'Warframes 0/2')
  expect(cards('Warframes')).toEqual(['Rhino'])
  expect(cards('Prime Warframes')).toEqual(['Rhino Prime'])
})

it('marks each item and material as owned or missing', async () => {
  render(<Page/>)
  await screen.findByRole('list', { name: 'Mastery items' })
  const soma = screen.getByRole('article', { name: 'Soma' })
  expect(soma).toHaveTextContent('not owned')
  expect(soma).toHaveTextContent('Blueprint: missing')
  expect(soma).toHaveTextContent('Ferrite: have')
  expect(soma).toHaveTextContent('Where Soma is sold')
})

it('keeps chosen items on a checklist that outlives the window', async () => {
  const { unmount } = render(<Page/>)
  await userEvent.click(await screen.findByRole('button', { name: 'Add Lex to my checklist' }))
  const list = screen.getByRole('region', { name: 'My checklist' })
  expect(within(list).getByRole('listitem')).toHaveTextContent('Ready to build now')
  unmount()
  render(<Page/>)
  const kept = await screen.findByRole('region', { name: 'My checklist' })
  await userEvent.click(within(kept).getByRole('button', { name: 'Remove Lex from my checklist' }))
  expect(kept).toHaveTextContent('Nothing here yet')
})

it('says what went wrong and tries again', async () => {
  backend.getMasteryCatalog.mockRejectedValueOnce('The item catalog has not been downloaded yet.')
  render(<Page/>)
  expect(await screen.findByRole('alert')).toHaveTextContent('has not been downloaded yet')
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('list', { name: 'Mastery items' })).toBeInTheDocument()
})

it('does not read the catalog when there is no inventory to compare it with', () => {
  render(<Page available={false}/>)
  expect(screen.getByText('Mastery needs an inventory read under Full access')).toBeInTheDocument()
  expect(backend.getMasteryCatalog).not.toHaveBeenCalled()
})
