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
import type { Holdings } from './mastery'
import capabilities from '../src-tauri/capabilities/default.json'

const none = { top: [], total: 0 }
const lanka: AcquisitionGuide = {
  path: '/Lotus/Weapons/ClanTech/Energy/Railgun',
  name: 'Lanka',
  image_url: 'lanka.png',
  class: 'primary',
  prime: false,
  max_rank: 30,
  rank_points: 100,
  sources: [],
  about: 'The Lanka fires a high velocity projectile.',
  mastery_rank: 10,
  blueprint_credits: 15000,
  platinum: null,
  build: { credits: 30000, seconds: 86400, quantity: 1 },
  drops: none,
  vaulted: false,
  wiki_url: 'https://wiki.warframe.com/w/Lanka',
  components: [
    { path: '/bp', name: 'Blueprint', image_url: null, blueprint: null, sources: [], count: 1, kind: 'blueprint', source: null, drops: none, relics: false, recipe: [], build: null },
    {
      path: '/Lotus/Types/Items/MiscItems/AlloyPlate', name: 'Alloy Plate', image_url: null, blueprint: null, sources: [], count: 600, kind: 'resource',
      source: 'Location: Venus, Phobos, Ceres.', relics: false, recipe: [], build: null,
      drops: { top: [{ location: 'Mars/Gradivus (Caches), Rotation B', chance: 12.65, rarity: 'Uncommon' }], total: 13 },
    },
    {
      path: '/Lotus/Types/Items/Research/EnergyComponent', name: 'Fieldron', image_url: null, blueprint: null, sources: [], count: 5, kind: 'resource',
      source: 'Location: Clan Research (Energy Lab in the Dojo)', relics: false, drops: none,
      build: { credits: 15000, seconds: 43200, quantity: 1 },
      recipe: [{ path: '/Lotus/Types/Items/Research/EnergyFragment', name: 'Fieldron Sample', image_url: null, count: 10, source: 'Location: Venus, Mars' }],
    },
    { path: '/Lotus/Weapons/Tenno/Bo', name: 'Bo', image_url: null, blueprint: null, sources: [], count: 1, kind: 'ingredient', source: null, drops: none, relics: false, recipe: [], build: null },
  ],
}

const ash: AcquisitionGuide = {
  path: '/Lotus/Powersuits/Ninja/Ninja', name: 'Ash', image_url: 'ash.png', class: 'frame', prime: false, about: null, mastery_rank: 0, max_rank: 30, rank_points: 200, sources: [], blueprint_credits: 35000, platinum: null,
  build: { credits: 25000, seconds: 259200, quantity: 1 }, drops: none, vaulted: false, wiki_url: null,
  components: [
    { path: '/Lotus/Types/Recipes/WarframeRecipes/AshBlueprint', name: 'Blueprint', image_url: null, blueprint: null, sources: [], count: 1, kind: 'blueprint', source: null, drops: none, relics: false, recipe: [], build: null },
    {
      path: '/Lotus/Types/Recipes/WarframeRecipes/AshChassisComponent', name: 'Chassis', image_url: 'chassis.png', blueprint: '/Lotus/Types/Recipes/WarframeRecipes/AshChassisBlueprint', sources: [], count: 1, kind: 'part', source: null, relics: false,
      drops: { top: [{ location: 'Earth/Grineer Shipyard (Assassination)', chance: 38.72, rarity: 'Common' }], total: 1 },
      build: { credits: 15000, seconds: 43200, quantity: 1 },
      recipe: [
        { path: '/Lotus/Types/Items/MiscItems/Morphic', name: 'Morphics', image_url: null, count: 1, source: 'Location: Mars, Phobos' },
        { path: '/Lotus/Types/Items/MiscItems/Ferrite', name: 'Ferrite', image_url: null, count: 1000, source: null },
      ],
    },
    { path: '/Lotus/Types/Items/MiscItems/OrokinCell', name: 'Orokin Cell', image_url: null, blueprint: null, sources: [], count: 1, kind: 'resource', source: null, drops: none, relics: false, recipe: [], build: null },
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
    render(<GuideHoverCard id={lanka.path} held={new Map()}/>)
    const card = await screen.findByRole('tooltip')
    expect(card).toHaveTextContent('Market: 15,000 credits')
    expect(card).toHaveTextContent('600× Alloy Plate, 5× Fieldron, Bo')
    expect(card).toHaveTextContent('30,000 credits · 1 day')
    expect(card).toHaveTextContent('Mastery rank 10')
    expect(card).toHaveTextContent('Click for the full guide')
  })

  it('asks the backend once per item however often it is hovered', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(lanka)
    const { unmount } = render(<GuideHoverCard id={lanka.path} held={new Map()}/>)
    await screen.findByRole('tooltip')
    unmount()
    render(<GuideHoverCard id={lanka.path} held={new Map()}/>)
    await screen.findByText(/Market: 15,000 credits/)
    expect(backend.getAcquisitionGuide).toHaveBeenCalledTimes(1)
  })
})

describe('GuideHoverCard readiness', () => {
  it('says how many materials are still missing', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(ash)
    render(<GuideHoverCard id={ash.path} held={new Map([['/Lotus/Types/Items/MiscItems/Ferrite', 2000]])}/>)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Missing 4 of 5')
  })

  it('says when everything is in hand', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(ash)
    render(<GuideHoverCard id={ash.path} held={new Map([
      ['/Lotus/Types/Recipes/WarframeRecipes/AshBlueprint', 1],
      ['/Lotus/Types/Recipes/WarframeRecipes/AshChassisComponent', 1],
      ['/Lotus/Types/Items/MiscItems/OrokinCell', 1],
    ])}/>)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('You have everything to build it')
  })

  it('gives a family item its family line', async () => {
    backend.getAcquisitionGuide.mockResolvedValue({ ...lanka, name: 'Kuva Hek', blueprint_credits: null, components: [] })
    render(<GuideHoverCard id="/Lotus/Weapons/Grineer/KuvaHek" held={new Map()}/>)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Vanquish a Kuva Lich carrying it.')
  })
})

describe('GuidePage', () => {
  const list = { paths: [] as string[], toggle: vi.fn() }
  function renderPage(held = new Map<string, number>(), id = lanka.path, name = 'Lanka', more: Partial<Holdings> = {}) {
    const holdings: Holdings = { held, mastered: new Set(), account: { rank: null, credits: null, ranks: {}, building: {} }, ...more }
    const onBack = vi.fn()
    const onOpen = vi.fn()
    render(<GuidePage id={id} name={name} holdings={holdings} list={list} onBack={onBack} onOpen={onOpen}/>)
    return { onBack, onOpen }
  }

  it('walks through what to do next, with where the first missing thing comes from', async () => {
    backend.getAcquisitionGuide.mockResolvedValue({ ...ash, sources: ['In-game Market: blueprint for 35,000 credits'], blueprint_credits: null })
    renderPage(new Map([['/Lotus/Types/Recipes/WarframeRecipes/AshChassisBlueprint', 1]]), ash.path, 'Ash')
    const region = await screen.findByRole('region', { name: 'What to do next' })
    const steps = within(region).getAllByRole('listitem')
    expect(steps[0]).toHaveAttribute('aria-current', 'step')
    expect(steps[0]).toHaveTextContent('Get the Ash blueprint')
    expect(steps[0]).toHaveTextContent('In-game Market: blueprint for 35,000 credits')
    expect(steps[1]).toHaveTextContent('Build the Chassis in the foundry')
    expect(steps[1]).toHaveTextContent('Still short: 1 more Morphics, 1,000 more Ferrite')
    expect(steps.filter(step => step.hasAttribute('aria-current'))).toHaveLength(1)
  })

  it('says an item is mastered and leaves nothing to do', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(ash)
    renderPage(new Map(), ash.path, 'Ash', { mastered: new Set([ash.path]) })
    const region = await screen.findByRole('region', { name: 'Mastered' })
    expect(within(region).queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText('Not owned')).toBeInTheDocument()
  })

  it('names the lab a part is researched in', async () => {
    backend.getAcquisitionGuide.mockResolvedValue({ ...ash, components: ash.components.map(part => part.name === 'Chassis' ? { ...part, sources: ['Clan Dojo: Tenno Lab research'] } : part) })
    renderPage(new Map(), ash.path, 'Ash')
    const chassis = await screen.findByRole('listitem', { name: 'Chassis' })
    expect(chassis).toHaveTextContent('Blueprint fromClan Dojo: Tenno Lab research')
  })

  it('adds the item to the checklist', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(ash)
    renderPage(new Map(), ash.path, 'Ash')
    await userEvent.click(await screen.findByRole('button', { name: 'Add to my checklist' }))
    expect(list.toggle).toHaveBeenCalledWith(ash.path)
  })

  it('checks every resource the item and its parts take against what is held', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(ash)
    renderPage(new Map([['/Lotus/Types/Items/MiscItems/Ferrite', 2500], ['/Lotus/Types/Items/MiscItems/OrokinCell', 1]]), ash.path, 'Ash')
    const checker = await screen.findByRole('region', { name: 'Resource check' })
    expect(checker).toHaveTextContent('Missing 3 of 5')
    expect(checker).toHaveTextContent('40,000 credits')
    const ferrite = within(checker).getByRole('row', { name: /Ferrite/ })
    expect(ferrite).toHaveTextContent('1,000')
    expect(ferrite).toHaveTextContent('2,500')
    expect(ferrite).toHaveTextContent('Enough')
    const morphics = within(checker).getByRole('row', { name: /Morphics/ })
    expect(morphics).toHaveTextContent('Short 1')
  })

  it('lists what a Warframe part takes, with what is held of each', async () => {
    backend.getAcquisitionGuide.mockResolvedValue(ash)
    renderPage(new Map([['/Lotus/Types/Items/MiscItems/Ferrite', 2500]]), ash.path, 'Ash')
    const chassis = await screen.findByRole('listitem', { name: 'Chassis' })
    expect(chassis).toHaveTextContent('Built from')
    expect(within(chassis).getByText(/1,000× Ferrite/)).toHaveTextContent('have 2,500')
    expect(within(chassis).getByText(/1× Morphics/)).toHaveTextContent('Location: Mars, Phobos')
    expect(chassis).toHaveTextContent('15,000 credits · 12 hours')
  })

  it('explains the family way to get an item, beside what the catalog has', async () => {
    backend.getAcquisitionGuide.mockResolvedValue({ ...lanka, name: 'Tenet Envoy', blueprint_credits: null, components: [] })
    renderPage(new Map(), '/Lotus/Weapons/Corpus/TenetEnvoy', 'Tenet Envoy')
    const family = await screen.findByRole('region', { name: 'How to get Tenet weapons' })
    expect(family).toHaveTextContent('Sister of Parvos')
    expect(within(family).getAllByRole('listitem').length).toBeGreaterThan(2)
  })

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
