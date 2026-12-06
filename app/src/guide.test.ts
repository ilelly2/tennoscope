import { describe, expect, it } from 'vitest'
import type { AcquisitionGuide, GuidePart } from './backend'
import { blueprintSources, catalogPath, dropLine, formatDuration, heldCounts, needsLine } from './guide'

const none = { top: [], total: 0 }
function part(overrides: Partial<GuidePart>): GuidePart {
  return { path: '/p', name: 'Part', count: 1, kind: 'part', source: null, drops: none, relics: false, recipe: [], build: null, ...overrides }
}
function guide(overrides: Partial<AcquisitionGuide>): AcquisitionGuide {
  return {
    path: '/Lotus/Item', name: 'Item', about: null, mastery_rank: 0, blueprint_credits: null, platinum: null,
    build: null, drops: none, components: [], vaulted: false, wiki_url: null, ...overrides,
  }
}

describe('formatDuration', () => {
  it('reads foundry times the way the foundry does', () => {
    expect(formatDuration(0)).toBe('instant')
    expect(formatDuration(60)).toBe('1 minute')
    expect(formatDuration(90 * 60)).toBe('1 hour 30 minutes')
    expect(formatDuration(43200)).toBe('12 hours')
    expect(formatDuration(86400)).toBe('1 day')
    expect(formatDuration(129600)).toBe('1 day 12 hours')
    expect(formatDuration(259200)).toBe('3 days')
  })
})

describe('blueprintSources', () => {
  it('names the Market price of a bought blueprint, and the built price beside it', () => {
    expect(blueprintSources(guide({ blueprint_credits: 100000, platinum: 375, components: [part({ name: 'Blueprint', kind: 'blueprint' })] })))
      .toEqual(['Market: 100,000 credits', 'Or buy it built: 375 platinum'])
  })

  it('names the best place a dropped blueprint drops', () => {
    const drops = { top: [{ location: 'Neptune/Arva Vector (Skirmish), Rotation B', chance: 4.65, rarity: 'Rare' }], total: 8 }
    expect(blueprintSources(guide({ components: [part({ name: 'Blueprint', kind: 'blueprint', drops })] })))
      .toEqual(['Drops: Neptune/Arva Vector (Skirmish), Rotation B (4.65%), and 7 more places'])
  })

  it('lists relics for a Prime, and says when they are vaulted', () => {
    const drops = { top: [{ location: 'Axi N3 Relic', chance: null, rarity: 'Uncommon' }, { location: 'Lith H10 Relic', chance: null, rarity: 'Uncommon' }], total: 2 }
    const prime = guide({ components: [part({ name: 'Blueprint', kind: 'blueprint', drops, relics: true })] })
    expect(blueprintSources(prime)).toEqual(['Void Relics: Axi N3, Lith H10'])
    expect(blueprintSources({ ...prime, vaulted: true })).toEqual([
      'Void Relics: Axi N3, Lith H10',
      'Vaulted: these relics no longer drop. Trade for the parts or wait for a Prime Resurgence.',
    ])
  })

  it('says plainly when the catalog has no source', () => {
    expect(blueprintSources(guide({}))).toEqual(['The catalog lists no source for this item. The wiki has the details.'])
  })
})

describe('needsLine', () => {
  it('lists what the foundry takes, counting anything taken more than once', () => {
    expect(needsLine(guide({ components: [
      part({ name: 'Blueprint', kind: 'blueprint' }),
      part({ name: 'Chassis' }),
      part({ name: 'Orokin Cell', kind: 'resource', count: 3 }),
      part({ name: 'Bronco Prime', kind: 'ingredient', count: 2 }),
    ] }))).toBe('Chassis, 3× Orokin Cell, 2× Bronco Prime')
    expect(needsLine(guide({}))).toBeNull()
  })
})

describe('dropLine', () => {
  it('reads a chance, or the rarity where there is no chance', () => {
    expect(dropLine({ location: 'Cache', chance: 12.65, rarity: 'Uncommon' })).toBe('Cache · 12.65%')
    expect(dropLine({ location: 'Axi N3 Relic', chance: null, rarity: 'Uncommon' })).toBe('Axi N3 Relic · Uncommon')
    expect(dropLine({ location: 'Enemy', chance: null, rarity: null })).toBe('Enemy')
  })
})

describe('heldCounts', () => {
  it('sums held copies by catalog path, across ranked rows', () => {
    const held = heldCounts([
      { id: '/Lotus/Gun#3', quantity: 1 },
      { id: '/Lotus/Gun#0', quantity: 2 },
      { id: '/Lotus/Cell', quantity: 7 },
    ])
    expect(held.get('/Lotus/Gun')).toBe(3)
    expect(held.get('/Lotus/Cell')).toBe(7)
    expect(catalogPath('/Lotus/Gun#3')).toBe('/Lotus/Gun')
  })
})
