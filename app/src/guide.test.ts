import { describe, expect, it } from 'vitest'
import type { AcquisitionGuide, GuidePart } from './backend'
import { blueprintSources, catalogPath, dropLine, familyGuide, formatDuration, heldCounts, needsLine, partSources, resourceChecklist } from './guide'

const none = { top: [], total: 0 }
function part(overrides: Partial<GuidePart>): GuidePart {
  return { path: '/p', name: 'Part', image_url: null, count: 1, kind: 'part', blueprint: null, sources: [], source: null, drops: none, relics: false, recipe: [], build: null, ...overrides }
}
function guide(overrides: Partial<AcquisitionGuide>): AcquisitionGuide {
  return {
    path: '/Lotus/Item', name: 'Item', image_url: null, class: 'primary', prime: false, about: null, mastery_rank: 0, max_rank: 30, rank_points: 100, sources: [], blueprint_credits: null, platinum: null,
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

  it('starts with the lab, quest or vendor it is known to come from', () => {
    expect(blueprintSources(guide({ sources: ['Clan Dojo: Energy Lab research'], platinum: 225 })))
      .toEqual(['Clan Dojo: Energy Lab research', 'Or buy it built: 225 platinum'])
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

  it('names the family way to get an item the catalog has no source for', () => {
    expect(blueprintSources(guide({ name: 'Kuva Bramma' }))).toEqual(['Vanquish a Kuva Lich carrying it.'])
  })
})

describe('partSources', () => {
  it('says where a part comes from, a known seller before its drops', () => {
    const drops = { top: [{ location: 'Deimos/Magnacidium, Rotation C', chance: 11, rarity: 'Rare' }], total: 3 }
    expect(partSources(part({ sources: ['Mother in the Necralisk'], drops })))
      .toEqual(['Mother in the Necralisk', 'Drops: Deimos/Magnacidium, Rotation C (11%), and 2 more places'])
    const relics = { top: [{ location: 'Axi N3 Relic', chance: null, rarity: 'Uncommon' }], total: 4 }
    expect(partSources(part({ drops: relics, relics: true }))).toEqual(['Void Relics: Axi N3, and 3 more relics'])
    expect(partSources(part({}))).toEqual([])
  })

  it('reads a vendor in the drop table as a vendor, once', () => {
    const drops = { top: [{ location: 'Vox Solaris, Hand', chance: 100, rarity: 'Common' }], total: 1 }
    expect(partSources(part({ drops }))).toEqual(['Sold by Vox Solaris, Hand'])
    expect(partSources(part({ sources: ['Little Duck of Vox Solaris in Fortuna, for 5,000 standing'], drops }))).toEqual(['Little Duck of Vox Solaris in Fortuna, for 5,000 standing'])
    const assured = { top: [{ location: 'Lua/Circulus (Survival), Rotation A', chance: 100, rarity: 'Common' }], total: 1 }
    expect(partSources(part({ drops: assured }))).toEqual(['Drops: Lua/Circulus (Survival), Rotation A (100%)'])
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

describe('familyGuide', () => {
  it('gives every weapon of a family the same guide', () => {
    expect(familyGuide('Kuva Bramma')?.title).toBe('Kuva weapons')
    expect(familyGuide('Kuva Twin Stubbas')).toBe(familyGuide('Kuva Hek'))
    expect(familyGuide('Tenet Exec')?.title).toBe('Tenet weapons')
    expect(familyGuide('Coda Hema')?.title).toBe('Coda weapons')
    expect(familyGuide('Dual Coda Torxica')?.title).toBe('Coda weapons')
    expect(familyGuide('Prisma Gorgon')?.title).toBe('Prisma items')
    expect(familyGuide('Latron Wraith')?.title).toBe('Wraith and Vandal weapons')
    expect(familyGuide('Quanta Vandal')?.title).toBe('Wraith and Vandal weapons')
    expect(familyGuide('Dex Nikana')?.title).toBe('Dex weapons')
    expect(familyGuide('Excalibur Prime')?.title).toBe('Founders items')
    expect(familyGuide('Smeeta Kavat')?.title).toBe('Kavats')
    expect(familyGuide('Panzer Vulpaphyla')?.title).toBe('Predasites and Vulpaphylas')
    expect(familyGuide('Mk1-Braton')?.title).toBe('Mk1 weapons')
  })

  it('leaves everything else to the catalog', () => {
    expect(familyGuide('Lanka')).toBeNull()
    expect(familyGuide('Ash Prime')).toBeNull()
    expect(familyGuide('Kuvasa')).toBeNull()
  })

  it('every family has a summary and steps', () => {
    for (const name of ['Kuva Hek', 'Tenet Envoy', 'Coda Pox', 'Prisma Lenz', 'Viper Wraith', 'Dex Furis', 'Lato Prime', 'Sunika Kubrow', 'Adarza Kavat', 'Vizier Predasite', 'Helminth Charger', 'Mk1-Paris']) {
      const family = familyGuide(name)!
      expect(family.summary.length, name).toBeGreaterThan(10)
      expect(family.steps.length, name).toBeGreaterThan(0)
    }
  })
})

describe('resourceChecklist', () => {
  const frame = guide({
    name: 'Ash Prime',
    build: { credits: 25000, seconds: 259200, quantity: 1 },
    components: [
      part({ path: '/bp', name: 'Blueprint', kind: 'blueprint' }),
      part({
        path: '/Chassis', name: 'Chassis', build: { credits: 15000, seconds: 43200, quantity: 1 },
        recipe: [{ path: '/Rubedo', name: 'Rubedo', image_url: null, count: 400, source: null }, { path: '/Gallium', name: 'Gallium', image_url: null, count: 3, source: null }],
      }),
      part({
        path: '/Systems', name: 'Systems', build: { credits: 15000, seconds: 43200, quantity: 1 },
        recipe: [{ path: '/Rubedo', name: 'Rubedo', image_url: null, count: 100, source: null }, { path: '/Cell', name: 'Orokin Cell', image_url: null, count: 1, source: null }],
      }),
      part({ path: '/Cell', name: 'Orokin Cell', kind: 'resource', count: 2 }),
    ],
  })

  it('totals every resource the item and its parts take, against what is held', () => {
    const check = resourceChecklist(frame, new Map([['/Rubedo', 450], ['/Cell', 5], ['/bp', 1]]))
    expect(check.lines.map(line => [line.name, line.need, line.have])).toEqual([
      ['Blueprint', 1, 1],
      ['Chassis', 1, 0],
      ['Systems', 1, 0],
      ['Orokin Cell', 3, 5],
      ['Rubedo', 500, 450],
      ['Gallium', 3, 0],
    ])
    expect(check.credits).toBe(55000)
    expect(check.missing).toBe(4)
    expect(check.ready).toBe(false)
  })

  it('does not count what an already built part would have taken', () => {
    const check = resourceChecklist(frame, new Map([['/bp', 1], ['/Chassis', 1], ['/Cell', 2], ['/Rubedo', 100]]))
    expect(check.lines.map(line => [line.name, line.need, line.have])).toEqual([
      ['Blueprint', 1, 1],
      ['Chassis', 1, 1],
      ['Systems', 1, 0],
      ['Orokin Cell', 3, 2],
      ['Rubedo', 100, 100],
    ])
    expect(check.credits).toBe(40000)
  })

  it('is ready when everything is held', () => {
    const check = resourceChecklist(frame, new Map([['/bp', 1], ['/Chassis', 1], ['/Systems', 1], ['/Cell', 2]]))
    expect(check.ready).toBe(true)
    expect(check.missing).toBe(0)
    expect(check.credits).toBe(25000)
  })

  it('counts a held part blueprint as the part, though its resources are still needed', () => {
    const check = resourceChecklist(frame, new Map([['/Chassis', 0]]))
    expect(check.lines.find(line => line.name === 'Chassis')?.have).toBe(0)
    const withBlueprint = resourceChecklist({
      ...frame,
      components: [part({ path: '/X/AshChassisComponent', name: 'Chassis', blueprint: '/X/AshChassisBlueprint', recipe: [{ path: '/Rubedo', name: 'Rubedo', image_url: null, count: 400, source: null }] })],
    }, new Map([['/X/AshChassisBlueprint', 1]]))
    expect(withBlueprint.lines.map(line => [line.name, line.need, line.have])).toEqual([['Chassis', 1, 1], ['Rubedo', 400, 0]])
  })

  it('does not ask for the resources of a part already in the foundry', () => {
    const check = resourceChecklist({
      ...frame,
      components: [part({ path: '/ChassisComponent', name: 'Chassis', blueprint: '/ChassisBlueprint', recipe: [{ path: '/Rubedo', name: 'Rubedo', image_url: null, count: 400, source: null }] })],
    }, new Map(), { '/ChassisBlueprint': 1 })
    expect(check.lines.map(line => [line.name, line.need, line.have])).toEqual([['Chassis', 1, 1]])
  })

  it('counts a weapon part held as its own blueprint', () => {
    const barrel = part({ path: '/Lotus/Types/Recipes/Weapons/WeaponParts/GunBarrel', name: 'Barrel', blueprint: '/Lotus/Types/Recipes/Weapons/WeaponParts/GunBarrelBlueprint' })
    expect(resourceChecklist({ ...frame, components: [barrel] }, new Map([[barrel.blueprint!, 1]])).lines[0].have).toBe(1)
  })
})
