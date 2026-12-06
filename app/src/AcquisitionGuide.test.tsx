import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const backend = vi.hoisted(() => ({ getAcquisitionGuide: vi.fn() }))
vi.mock('./backend', () => backend)
const opener = vi.hoisted(() => ({ openUrl: vi.fn(() => Promise.resolve()) }))
vi.mock('@tauri-apps/plugin-opener', () => opener)

import { GuideHoverCard, GuidePage } from './AcquisitionGuide'
import { resetGuideCacheForTests } from './guideCache'
import type { AcquisitionGuide } from './backend'
import capabilities from '../src-tauri/capabilities/default.json'

const none = { top: [], total: 0 }
const lanka: AcquisitionGuide = {
  path: '/Lotus/Weapons/ClanTech/Energy/Railgun',
  name: 'Lanka',
  about: 'The Lanka fires a high velocity projectile.',
  mastery_rank: 10,
  blueprint_credits: 15000,
  platinum: null,
  build: { credits: 30000, seconds: 86400, quantity: 1 },
  drops: none,
  vaulted: false,
  wiki_url: 'https://wiki.warframe.com/w/Lanka',
  components: [
    { path: '/bp', name: 'Blueprint', count: 1, kind: 'blueprint', source: null, drops: none, relics: false, recipe: [], build: null },
    {
      path: '/Lotus/Types/Items/MiscItems/AlloyPlate', name: 'Alloy Plate', count: 600, kind: 'resource',
      source: 'Location: Venus, Phobos, Ceres.', relics: false, recipe: [], build: null,
      drops: { top: [{ location: 'Mars/Gradivus (Caches), Rotation B', chance: 12.65, rarity: 'Uncommon' }], total: 13 },
    },
    {
      path: '/Lotus/Types/Items/Research/EnergyComponent', name: 'Fieldron', count: 5, kind: 'resource',
      source: 'Location: Clan Research (Energy Lab in the Dojo)', relics: false, drops: none,
      build: { credits: 15000, seconds: 43200, quantity: 1 },
      recipe: [{ path: '/Lotus/Types/Items/Research/EnergyFragment', name: 'Fieldron Sample', count: 10, source: 'Location: Venus, Mars' }],
    },
    { path: '/Lotus/Weapons/Tenno/Bo', name: 'Bo', count: 1, kind: 'ingredient', source: null, drops: none, relics: false, recipe: [], build: null },
  ],
}

beforeEach(() => {
  resetGuideCacheForTests()
  backend.getAcquisitionGuide.mockReset()
  opener.openUrl.mockClear()
})
afterEach(cleanup)

describe('GuideHoverCard', () => {
  it('summarises the blueprint, the materials and the build', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(lanka)
    render(<GuideHoverCard id={lanka.path}/>)
    const card = await screen.findByRole('tooltip')
    expect(card).toHaveTextContent('Market: 15,000 credits')
    expect(card).toHaveTextContent('600× Alloy Plate, 5× Fieldron, Bo')
    expect(card).toHaveTextContent('30,000 credits · 1 day')
    expect(card).toHaveTextContent('Mastery rank 10')
    expect(card).toHaveTextContent('Click for the full guide')
  })

  it('asks the backend once per item however often it is hovered', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(lanka)
    const { unmount } = render(<GuideHoverCard id={lanka.path}/>)
    await screen.findByRole('tooltip')
    unmount()
    render(<GuideHoverCard id={lanka.path}/>)
    await screen.findByText(/Market: 15,000 credits/)
    expect(backend.getAcquisitionGuide).toHaveBeenCalledTimes(1)
  })
})

describe('GuidePage', () => {
  function renderPage(held = new Map<string, number>()) {
    const onBack = vi.fn()
    const onOpen = vi.fn()
    render(<GuidePage id={lanka.path} name="Lanka" held={held} onBack={onBack} onOpen={onOpen}/>)
    return { onBack, onOpen }
  }

  it('lays out every material with what is held, where it is found and where it drops', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(lanka)
    renderPage(new Map([['/Lotus/Types/Items/MiscItems/AlloyPlate', 250]]))
    expect(await screen.findByRole('heading', { name: 'Lanka' })).toBeInTheDocument()
    expect(screen.getByText('Mastery rank 10')).toBeInTheDocument()

    const alloy = screen.getByRole('listitem', { name: 'Alloy Plate' })
    expect(alloy).toHaveTextContent('600×')
    expect(alloy).toHaveTextContent('You have 250')
    expect(alloy).toHaveTextContent('Location: Venus, Phobos, Ceres.')
    expect(alloy).toHaveTextContent('Mars/Gradivus (Caches), Rotation B · 12.65%')
    expect(alloy).toHaveTextContent('12 more places')

    const fieldron = screen.getByRole('listitem', { name: 'Fieldron' })
    expect(fieldron).toHaveTextContent('You have 0')
    expect(fieldron).toHaveTextContent('Crafted from')
    expect(within(fieldron).getByText(/10× Fieldron Sample/)).toHaveTextContent('Location: Venus, Mars')
    expect(fieldron).toHaveTextContent('15,000 credits · 12 hours')

    const foundry = screen.getByRole('region', { name: 'Foundry' })
    expect(foundry).toHaveTextContent('30,000 credits')
    expect(foundry).toHaveTextContent('1 day')
  })

  it('opens the wiki, goes back, and follows an ingredient to its own guide', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(lanka)
    const { onBack, onOpen } = renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Open wiki page' }))
    expect(opener.openUrl).toHaveBeenCalledWith('https://wiki.warframe.com/w/Lanka')
    await userEvent.click(screen.getByRole('button', { name: 'How to get Bo' }))
    expect(onOpen).toHaveBeenCalledWith('/Lotus/Weapons/Tenno/Bo', 'Bo')
    await userEvent.click(screen.getByRole('button', { name: 'Back to Mastery' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('says what went wrong when the guide cannot be read', async () => {
    backend.getAcquisitionGuide.mockRejectedValue('The item catalog has not been downloaded yet. Refresh the inventory once to fetch it.')
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh the inventory once')
    expect(screen.getByRole('button', { name: 'Back to Mastery' })).toBeInTheDocument()
  })

  it('says so when the catalog has no guide for the item', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(null)
    renderPage()
    expect(await screen.findByText('The catalog has nothing on how to get this item.')).toBeInTheDocument()
  })
})

it('the wiki is a site the opener capability allows', () => {
  const allowed = capabilities.permissions
    .flatMap(permission => typeof permission === 'object' && permission.identifier === 'opener:allow-open-url' ? permission.allow as { url?: string }[] : [])
    .flatMap(entry => entry.url ?? [])
  expect(allowed.some(pattern => pattern.endsWith('/**') && lanka.wiki_url!.startsWith(pattern.slice(0, -2)))).toBe(true)
})
